import { Injectable } from '@nestjs/common';
import { Device, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AppException } from '../../common/errors/app.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { AuthenticatedDevice } from '../../common/types/authenticated-device';
import { presentDevice } from '../../common/presenters/device.presenter';
import { requireTenantStores } from '../../common/access/store-access';
import {
  assertDeviceLimit,
  assertSubscriptionUsable,
  loadTenantPlan,
} from '../../common/utils/plan-limit.util';
import { runSerializable } from '../../common/utils/transaction.util';
import { envInt } from '../../common/utils/app-error.util';
import { randomToken, sha256 } from '../../common/utils/hash.util';
import { LicenseService } from './license.service';
import {
  ActivateDeviceDto,
  DeviceQueryDto,
  HeartbeatDto,
  LicenseRefreshDto,
  UpdateDeviceDto,
} from './dto/device.dto';

/** Devices removed by the owner no longer count against the plan limit. */
const COUNTABLE: Prisma.DeviceWhereInput = { deletedAt: null, status: { not: 'removed' } };

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly license: LicenseService,
  ) {}

  /** POST /devices/activate - registers a computer and returns its credential. */
  async activate(user: AuthenticatedUser, dto: ActivateDeviceDto, ip?: string) {
    const credential = `dc_${randomToken(32)}`;
    const credentialHash = sha256(credential);
    const now = new Date();

    const device = await runSerializable(this.prisma, async (tx) => {
      const plan = await loadTenantPlan(tx, user.tenantId);
      assertSubscriptionUsable(plan);

      await requireTenantStores(tx, user.tenantId, [dto.store_id]);

      const existing = await tx.device.findFirst({
        where: { tenantId: user.tenantId, deviceUid: dto.device_uid },
      });

      if (existing?.status === 'active') {
        throw new AppException(
          409,
          'DEVICE_ALREADY_ACTIVATED',
          'This computer is already activated. Ask the owner to block or remove it first.',
        );
      }
      if (existing?.status === 'blocked') {
        throw new AppException(
          403,
          'DEVICE_BLOCKED',
          'This computer was blocked by the owner. Contact the business owner.',
        );
      }

      const current = await tx.device.count({
        where: { tenantId: user.tenantId, ...COUNTABLE },
      });
      assertDeviceLimit(plan, current);

      let saved: Device;
      if (existing) {
        // A removed device may be registered again; it keeps its device_code so
        // history and receipt numbering stay stable.
        saved = await tx.device.update({
          where: { id: existing.id },
          data: {
            storeId: dto.store_id,
            name: dto.name,
            platform: dto.platform,
            osVersion: dto.os_version ?? null,
            appVersion: dto.app_version,
            credentialHash,
            status: 'active',
            activatedAt: now,
            lastSeenAt: null,
            lastSyncAt: null,
            deletedAt: null,
          },
        });
      } else {
        const deviceCode = await nextDeviceCode(tx, user.tenantId);

        saved = await tx.device.create({
          data: {
            tenantId: user.tenantId,
            storeId: dto.store_id,
            deviceUid: dto.device_uid,
            name: dto.name,
            deviceCode,
            platform: dto.platform,
            osVersion: dto.os_version ?? null,
            appVersion: dto.app_version,
            credentialHash,
            status: 'active',
            activatedAt: now,
          },
        });
      }

      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          deviceId: saved.id,
          action: existing ? 'device.reactivate' : 'device.activate',
          entity: 'device',
          entityId: saved.id,
          newData: {
            device_code: saved.deviceCode,
            store_id: saved.storeId,
            platform: saved.platform,
            app_version: saved.appVersion,
          },
          ip: ip ?? null,
        },
        tx,
      );

      return saved;
    });

    const state = await this.license.issue(device.id);

    return {
      device: presentDevice(device),
      device_credential: credential,
      license: state.license,
      license_status: state.status,
      license_reason: state.reason,
      license_expires_at: state.expires_at,
      server_time: new Date().toISOString(),
    };
  }

  /** GET /devices */
  async list(user: AuthenticatedUser, query: DeviceQueryDto) {
    const where: Prisma.DeviceWhereInput = {
      tenantId: user.tenantId,
      deletedAt: null,
    };
    if (query.store_id) {
      where.storeId = query.store_id;
    }
    if (query.status) {
      where.status = query.status;
    }

    const devices = await this.prisma.device.findMany({
      where,
      orderBy: [{ deviceCode: 'asc' }],
    });
    return devices.map(presentDevice);
  }

  /** PATCH /devices/:id - rename or block. Sessions of a blocked device end. */
  async update(user: AuthenticatedUser, id: string, dto: UpdateDeviceDto, ip?: string) {
    const existing = await this.findDevice(user.tenantId, id);

    if (!dto.name && !dto.status) {
      throw new AppException(400, 'NO_FIELDS', 'Provide a name or a status to update');
    }

    const data: Prisma.DeviceUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.status !== undefined) data.status = dto.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const device = await tx.device.update({ where: { id }, data });

      if (dto.status === 'blocked') {
        // A blocked computer must not keep a signed-in user session.
        await tx.session.updateMany({
          where: { tenantId: user.tenantId, deviceId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          deviceId: id,
          action: dto.status === 'blocked' ? 'device.block' : 'device.update',
          entity: 'device',
          entityId: id,
          oldData: { name: existing.name, status: existing.status },
          newData: { name: device.name, status: device.status },
          ip: ip ?? null,
        },
        tx,
      );

      return device;
    });

    return presentDevice(updated);
  }

  /** DELETE /devices/:id - keeps the row and audit history, revokes the credential. */
  async remove(user: AuthenticatedUser, id: string, ip?: string) {
    const existing = await this.findDevice(user.tenantId, id);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id },
        data: { status: 'removed', deletedAt: now },
      });
      await tx.session.updateMany({
        where: { tenantId: user.tenantId, deviceId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          deviceId: id,
          action: 'device.remove',
          entity: 'device',
          entityId: id,
          oldData: { device_code: existing.deviceCode, status: existing.status },
          newData: { status: 'removed' },
          ip: ip ?? null,
        },
        tx,
      );
    });

    return {
      id,
      device_code: existing.deviceCode,
      status: 'removed' as const,
      removed_at: now.toISOString(),
    };
  }

  /** POST /devices/heartbeat - device credential only. */
  async heartbeat(device: AuthenticatedDevice, dto: HeartbeatDto) {
    const now = new Date();
    const deviceTime = new Date(dto.device_time);
    if (Number.isNaN(deviceTime.getTime())) {
      throw new AppException(400, 'VALIDATION_ERROR', 'Invalid data', [
        { field: 'device_time', issue: 'must be an ISO 8601 timestamp' },
      ]);
    }

    const updated = await this.prisma.device.update({
      where: { id: device.id },
      data: { lastSeenAt: now, appVersion: dto.app_version },
    });

    const skewSeconds = Math.round((deviceTime.getTime() - now.getTime()) / 1000);
    const allowedSkew = envInt('DEVICE_CLOCK_SKEW_SECONDS', 300);
    if (Math.abs(skewSeconds) > allowedSkew) {
      // Offline timestamps can be faked; keep a record when the clock jumps.
      await this.audit.log({
        tenantId: device.tenantId,
        actorType: 'device',
        deviceId: device.id,
        action: 'device.clock_skew',
        entity: 'device',
        entityId: device.id,
        newData: {
          skew_seconds: skewSeconds,
          device_time: deviceTime.toISOString(),
          server_time: now.toISOString(),
        },
      });
    }

    return {
      device_id: device.id,
      device_code: device.deviceCode,
      store_id: device.storeId,
      status: updated.status,
      app_version: updated.appVersion,
      pending_count: dto.pending_count,
      server_time: now.toISOString(),
      clock_skew_seconds: skewSeconds,
      last_seen_at: updated.lastSeenAt ? updated.lastSeenAt.toISOString() : null,
    };
  }

  /** POST /license/refresh - device credential only. */
  async refreshLicense(device: AuthenticatedDevice, dto: LicenseRefreshDto) {
    const now = new Date();
    await this.prisma.device.update({
      where: { id: device.id },
      data: { appVersion: dto.app_version, lastSeenAt: now },
    });

    const state = await this.license.issue(device.id);

    return {
      ...state,
      app_version: dto.app_version,
      server_time: now.toISOString(),
    };
  }

  private async findDevice(tenantId: string, id: string): Promise<Device> {
    const device = await this.prisma.device.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!device) {
      throw new AppException(404, 'DEVICE_NOT_FOUND', 'Device not found');
    }
    return device;
  }
}

/** Next sequential device code (D01, D02, ...), unique per tenant. */
async function nextDeviceCode(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<string> {
  const rows = await tx.device.findMany({
    where: { tenantId },
    select: { deviceCode: true },
  });

  let highest = 0;
  for (const row of rows) {
    const match = /^D(\d+)$/.exec(row.deviceCode);
    if (match) {
      highest = Math.max(highest, Number.parseInt(match[1], 10));
    }
  }
  return `D${String(highest + 1).padStart(2, '0')}`;
}
