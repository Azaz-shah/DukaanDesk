import { Injectable } from '@nestjs/common';
import { Prisma, StoreSetting } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AppException } from '../../common/errors/app.exception';
import { PaginatedResult } from '../../common/http/paginated-result';
import { toPaginationSlice } from '../../common/dto/pagination.dto';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { presentStore, presentStoreSettings } from '../../common/presenters/store.presenter';
import { requirePermittedStore } from '../../common/access/store-access';
import {
  assertStoreLimit,
  assertSubscriptionUsable,
  loadTenantPlan,
} from '../../common/utils/plan-limit.util';
import { runSerializable } from '../../common/utils/transaction.util';
import { CreateStoreDto, StoreQueryDto, UpdateStoreDto, UpdateStoreSettingsDto } from './dto/store.dto';

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** GET /stores - owners see all stores, staff only their assignments. */
  async list(user: AuthenticatedUser, query: StoreQueryDto) {
    const { page, limit, skip, take } = toPaginationSlice(query);

    const where: Prisma.StoreWhereInput = {
      tenantId: user.tenantId,
      deletedAt: null,
    };

    if (user.role !== 'owner') {
      where.users = { some: { userId: user.id } };
    }
    if (query.is_active !== undefined) {
      where.isActive = query.is_active;
    }
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { code: { contains: query.q, mode: 'insensitive' } },
        { phone: { contains: query.q, mode: 'insensitive' } },
        { city: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    const [total, stores] = await this.prisma.$transaction([
      this.prisma.store.count({ where }),
      this.prisma.store.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }],
        skip,
        take,
      }),
    ]);

    return new PaginatedResult(stores.map(presentStore), { page, limit, total });
  }

  /** POST /stores - creating a store respects the plan limit. */
  async create(user: AuthenticatedUser, dto: CreateStoreDto, ip?: string) {
    const store = await runSerializable(this.prisma, async (tx) => {
      const plan = await loadTenantPlan(tx, user.tenantId);
      assertSubscriptionUsable(plan);

      const current = await tx.store.count({
        where: { tenantId: user.tenantId, deletedAt: null },
      });
      assertStoreLimit(plan, current);

      const created = await tx.store.create({
        data: {
          tenantId: user.tenantId,
          name: dto.name,
          code: dto.code,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          city: dto.city ?? null,
        },
      });

      await tx.storeSetting.create({
        data: { tenantId: user.tenantId, storeId: created.id },
      });

      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          action: 'store.create',
          entity: 'store',
          entityId: created.id,
          newData: { name: created.name, code: created.code },
          ip: ip ?? null,
        },
        tx,
      );

      return created;
    });

    return presentStore(store);
  }

  /** GET /stores/:id */
  async detail(user: AuthenticatedUser, storeId: string) {
    const store = await requirePermittedStore(this.prisma, user, storeId);
    const staffCount = await this.prisma.userStore.count({
      where: { tenantId: user.tenantId, storeId },
    });
    return { ...presentStore(store), staff_count: staffCount };
  }

  /** PATCH /stores/:id */
  async update(user: AuthenticatedUser, storeId: string, dto: UpdateStoreDto, ip?: string) {
    const existing = await requirePermittedStore(this.prisma, user, storeId);
    const data: Prisma.StoreUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.is_active !== undefined) data.isActive = dto.is_active;

    if (Object.keys(data).length === 0) {
      throw new AppException(400, 'NO_FIELDS', 'Provide at least one field to update');
    }

    const updated = await this.prisma.store.update({ where: { id: storeId }, data });

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'user',
      actorId: user.id,
      action: dto.is_active === false ? 'store.deactivate' : 'store.update',
      entity: 'store',
      entityId: storeId,
      oldData: { ...presentStore(existing) },
      newData: { ...presentStore(updated) },
      ip: ip ?? null,
    });

    return presentStore(updated);
  }

  /** GET /stores/:id/settings - defaults are created on first read. */
  async getSettings(user: AuthenticatedUser, storeId: string) {
    await requirePermittedStore(this.prisma, user, storeId);
    const settings = await this.ensureSettings(user.tenantId, storeId);
    return presentStoreSettings(settings);
  }

  /** PUT /stores/:id/settings - full replacement of the receipt settings. */
  async replaceSettings(
    user: AuthenticatedUser,
    storeId: string,
    dto: UpdateStoreSettingsDto,
    ip?: string,
  ) {
    await requirePermittedStore(this.prisma, user, storeId);
    const values = {
      receiptHeader: dto.receipt_header ?? null,
      receiptFooter: dto.receipt_footer ?? null,
      logoUrl: dto.logo_url ?? null,
      paperWidth: dto.paper_width,
      taxInclusive: dto.tax_inclusive,
      allowNegativeStock: dto.allow_negative_stock,
      maxCashierDiscountPct: new Prisma.Decimal(dto.max_cashier_discount_pct),
    };

    const settings = await this.prisma.storeSetting.upsert({
      where: { storeId },
      update: values,
      create: { tenantId: user.tenantId, storeId, ...values },
    });

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'user',
      actorId: user.id,
      action: 'store.settings_update',
      entity: 'store_setting',
      entityId: settings.id,
      newData: {
        store_id: storeId,
        receipt_header: values.receiptHeader,
        receipt_footer: values.receiptFooter,
        logo_url: values.logoUrl,
        paper_width: values.paperWidth,
        tax_inclusive: values.taxInclusive,
        allow_negative_stock: values.allowNegativeStock,
        max_cashier_discount_pct: dto.max_cashier_discount_pct,
      },
      ip: ip ?? null,
    });

    return presentStoreSettings(settings);
  }

  private async ensureSettings(tenantId: string, storeId: string): Promise<StoreSetting> {
    const existing = await this.prisma.storeSetting.findUnique({ where: { storeId } });
    if (existing) {
      return existing;
    }
    return this.prisma.storeSetting.create({ data: { tenantId, storeId } });
  }
}
