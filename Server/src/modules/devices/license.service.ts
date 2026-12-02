import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { Plan, Subscription, Tenant } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { addDays } from '../../common/utils/app-error.util';

export type LicenseStatus = 'active' | 'restricted';

export interface LicenseState {
  status: LicenseStatus;
  reason: string | null;
  license: string | null;
  license_id: string | null;
  issued_at: string | null;
  expires_at: string | null;
  subscription_period_end: string | null;
}

type LicenseContext = {
  tenant: Tenant & { subscription: (Subscription & { plan: Plan }) | null };
  device: { id: string; tenantId: string; storeId: string; deviceCode: string; status: string; deletedAt: Date | null };
  store: { id: string };
};

/**
 * Issues the signed offline license the desktop app stores.
 *
 * expires_at = earlier of (now + plan.offline_days) and the subscription
 * boundary (period_end + grace_days, or trial_ends_at for trials).
 * A restricted state returns no license so the app can block new sales.
 */
@Injectable()
export class LicenseService {
  private readonly jwt: JwtService;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const secret = config.get<string>('LICENSE_SIGNING_SECRET');
    if (!secret) {
      throw new Error('LICENSE_SIGNING_SECRET is not configured');
    }
    this.jwt = new JwtService({ secret, signOptions: { algorithm: 'HS256' } });
  }

  /** Builds the license state of a device inside the caller's tenant. */
  async issue(deviceId: string): Promise<LicenseState> {
    const device = await this.prisma.device.findUnique({
      where: { id: deviceId },
      include: {
        store: { select: { id: true } },
        tenant: { include: { subscription: { include: { plan: true } } } },
      },
    });

    if (!device) {
      throw new AppException(404, 'DEVICE_NOT_FOUND', 'Device not found');
    }

    return this.evaluate({
      tenant: device.tenant,
      device: {
        id: device.id,
        tenantId: device.tenantId,
        storeId: device.storeId,
        deviceCode: device.deviceCode,
        status: device.status,
        deletedAt: device.deletedAt,
      },
      store: device.store,
    });
  }

  private async evaluate(context: LicenseContext): Promise<LicenseState> {
    const now = new Date();
    const restricted = (reason: string): LicenseState => ({
      status: 'restricted',
      reason,
      license: null,
      license_id: null,
      issued_at: now.toISOString(),
      expires_at: null,
      subscription_period_end:
        context.tenant.subscription?.periodEnd.toISOString() ?? null,
    });

    if (!context.device || context.device.deletedAt) {
      return restricted('DEVICE_REMOVED');
    }
    if (context.device.status !== 'active') {
      return restricted('DEVICE_BLOCKED');
    }
    if (
      context.tenant.deletedAt ||
      context.tenant.status === 'suspended' ||
      context.tenant.status === 'cancelled'
    ) {
      return restricted('TENANT_INACTIVE');
    }

    const subscription = context.tenant.subscription;
    if (!subscription) {
      return restricted('NO_SUBSCRIPTION');
    }
    if (subscription.status === 'expired' || subscription.status === 'cancelled') {
      return restricted('SUBSCRIPTION_INACTIVE');
    }

    const plan = subscription.plan;
    const boundary =
      subscription.status === 'trial'
        ? (subscription.trialEndsAt ?? subscription.periodEnd)
        : addDays(subscription.periodEnd, plan.graceDays);

    if (boundary.getTime() <= now.getTime()) {
      return restricted(
        subscription.status === 'trial' ? 'TRIAL_EXPIRED' : 'SUBSCRIPTION_EXPIRED',
      );
    }

    const expiresAt = new Date(
      Math.min(addDays(now, plan.offlineDays).getTime(), boundary.getTime()),
    );
    const issuedAt = now.toISOString();
    const licenseId = randomUUID();

    const token = await this.jwt.signAsync({
      typ: 'license',
      license_id: licenseId,
      tenant_id: context.device.tenantId,
      device_id: context.device.id,
      store_id: context.device.storeId,
      device_code: context.device.deviceCode,
      plan_code: plan.code,
      features: plan.features ?? null,
      issued_at: issuedAt,
      expires_at: expiresAt.toISOString(),
      subscription_period_end: subscription.periodEnd.toISOString(),
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(expiresAt.getTime() / 1000),
    });

    return {
      status: 'active',
      reason: null,
      license: token,
      license_id: licenseId,
      issued_at: issuedAt,
      expires_at: expiresAt.toISOString(),
      subscription_period_end: subscription.periodEnd.toISOString(),
    };
  }
}
