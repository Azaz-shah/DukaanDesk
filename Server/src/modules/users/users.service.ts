import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AppException } from '../../common/errors/app.exception';
import { PaginatedResult } from '../../common/http/paginated-result';
import { toPaginationSlice } from '../../common/dto/pagination.dto';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { presentUser } from '../../common/presenters/user.presenter';
import { accessibleStoreIds, requireTenantStores } from '../../common/access/store-access';
import {
  assertSubscriptionUsable,
  assertUserLimit,
  loadTenantPlan,
} from '../../common/utils/plan-limit.util';
import { runSerializable } from '../../common/utils/transaction.util';
import { hashSecret } from '../../common/utils/hash.util';
import {
  CreateUserDto,
  UpdateCredentialsDto,
  UpdateUserDto,
  UserQueryDto,
} from './dto/user.dto';

type UserWithStores = User & { stores: { storeId: string }[] };

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** GET /users - owners see all staff, managers only staff of their stores. */
  async list(user: AuthenticatedUser, query: UserQueryDto) {
    const { page, limit, skip, take } = toPaginationSlice(query);
    const where: Prisma.UserWhereInput = {
      tenantId: user.tenantId,
      deletedAt: null,
      AND: [],
    };
    const and = where.AND as Prisma.UserWhereInput[];

    if (user.role !== 'owner') {
      const scope = await accessibleStoreIds(this.prisma, user);
      and.push({ stores: { some: { storeId: { in: scope } } } });
    }
    if (query.store_id) {
      if (user.role !== 'owner') {
        const scope = await accessibleStoreIds(this.prisma, user);
        if (!scope.includes(query.store_id)) {
          throw new AppException(
            403,
            'STORE_NOT_PERMITTED',
            'You do not have access to this store',
          );
        }
      }
      and.push({ stores: { some: { storeId: query.store_id } } });
    }
    if (query.role) {
      where.role = query.role;
    }
    if (query.q) {
      and.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { username: { contains: query.q, mode: 'insensitive' } },
          { email: { contains: query.q, mode: 'insensitive' } },
          { phone: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    }

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: { stores: { select: { storeId: true } } },
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        skip,
        take,
      }),
    ]);

    return new PaginatedResult(
      users.map((row) => presentUser(row, storeIds(row))),
      { page, limit, total },
    );
  }

  /** POST /users - creating staff respects the plan user limit. */
  async create(user: AuthenticatedUser, dto: CreateUserDto, ip?: string) {
    if (dto.email) {
      const taken = await this.prisma.user.findFirst({
        where: { email: dto.email.toLowerCase() },
        select: { id: true },
      });
      if (taken) {
        throw new AppException(409, 'EMAIL_TAKEN', 'This email is already registered', [
          { field: 'email', issue: 'already registered' },
        ]);
      }
    }

    const passwordHash = await hashSecret(dto.password);
    const pinHash = dto.pin ? await hashSecret(dto.pin) : null;

    const created = await runSerializable(this.prisma, async (tx) => {
      const plan = await loadTenantPlan(tx, user.tenantId);
      assertSubscriptionUsable(plan);

      const current = await tx.user.count({
        where: { tenantId: user.tenantId, deletedAt: null },
      });
      assertUserLimit(plan, current);

      const storeIds = await requireTenantStores(tx, user.tenantId, dto.store_ids);

      const duplicate = await tx.user.findFirst({
        where: { tenantId: user.tenantId, username: dto.username },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppException(409, 'USERNAME_TAKEN', 'This username is already used', [
          { field: 'username', issue: 'already exists in this business' },
        ]);
      }

      const staff = await tx.user.create({
        data: {
          tenantId: user.tenantId,
          name: dto.name,
          username: dto.username,
          email: dto.email ? dto.email.toLowerCase() : null,
          phone: dto.phone ?? null,
          passwordHash,
          pinHash,
          role: dto.role,
        },
      });

      await tx.userStore.createMany({
        data: storeIds.map((storeId) => ({
          tenantId: user.tenantId,
          userId: staff.id,
          storeId,
        })),
      });

      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          action: 'user.create',
          entity: 'user',
          entityId: staff.id,
          newData: { name: staff.name, username: staff.username, role: staff.role, store_ids: storeIds },
          ip: ip ?? null,
        },
        tx,
      );

      return { staff, storeIds };
    });

    return presentUser(created.staff, created.storeIds);
  }

  /** GET /users/:id */
  async detail(user: AuthenticatedUser, id: string) {
    const staff = await this.findOneInScope(user, id);
    const links = await this.prisma.userStore.findMany({
      where: { tenantId: user.tenantId, userId: id },
      select: { storeId: true },
    });
    return presentUser(staff, links.map((link) => link.storeId));
  }

  /** PATCH /users/:id */
  async update(user: AuthenticatedUser, id: string, dto: UpdateUserDto, ip?: string) {
    const existing = await this.findTenantUser(user.tenantId, id);
    const isSelf = existing.id === user.id;

    if (isSelf && dto.is_active === false) {
      throw new AppException(
        422,
        'CANNOT_DEACTIVATE_SELF',
        'You cannot deactivate your own account',
      );
    }
    if (isSelf && dto.role && dto.role !== existing.role) {
      throw new AppException(422, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role');
    }
    if (dto.email && dto.email.toLowerCase() !== existing.email) {
      const taken = await this.prisma.user.findFirst({
        where: { email: dto.email.toLowerCase(), id: { not: id } },
        select: { id: true },
      });
      if (taken) {
        throw new AppException(409, 'EMAIL_TAKEN', 'This email is already registered', [
          { field: 'email', issue: 'already registered' },
        ]);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.UserUpdateInput = {};
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.email !== undefined) data.email = dto.email ? dto.email.toLowerCase() : null;
      if (dto.phone !== undefined) data.phone = dto.phone;
      if (dto.role !== undefined) data.role = dto.role;
      if (dto.is_active !== undefined) data.isActive = dto.is_active;
      if (dto.role !== undefined && dto.role !== 'owner') {
        // A role change must not leave an inactive account as the only owner.
        const owners = await tx.user.count({
          where: { tenantId: user.tenantId, role: 'owner', deletedAt: null, isActive: true },
        });
        if (existing.role === 'owner' && owners <= 1) {
          throw new AppException(
            422,
            'LAST_OWNER',
            'This is the only owner of the business. Assign another owner first.',
          );
        }
      }

      let storeIds: string[] | undefined;
      if (dto.store_ids) {
        storeIds = await requireTenantStores(tx, user.tenantId, dto.store_ids);
        await tx.userStore.deleteMany({ where: { tenantId: user.tenantId, userId: id } });
        await tx.userStore.createMany({
          data: storeIds.map((storeId) => ({
            tenantId: user.tenantId,
            userId: id,
            storeId,
          })),
        });
      }

      if (Object.keys(data).length === 0 && !storeIds) {
        throw new AppException(400, 'NO_FIELDS', 'Provide at least one field to update');
      }

      const staff = Object.keys(data).length
        ? await tx.user.update({ where: { id }, data })
        : existing;

      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          action: 'user.update',
          entity: 'user',
          entityId: id,
          oldData: {
            name: existing.name,
            email: existing.email,
            phone: existing.phone,
            role: existing.role,
            is_active: existing.isActive,
          },
          newData: {
            name: staff.name,
            email: staff.email,
            phone: staff.phone,
            role: staff.role,
            is_active: staff.isActive,
            ...(storeIds ? { store_ids: storeIds } : {}),
          },
          ip: ip ?? null,
        },
        tx,
      );

      return staff;
    });

    const links = await this.prisma.userStore.findMany({
      where: { tenantId: user.tenantId, userId: id },
      select: { storeId: true },
    });
    return presentUser(updated, links.map((link) => link.storeId));
  }

  /** PUT /users/:id/credentials - password and/or PIN reset by the owner. */
  async updateCredentials(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateCredentialsDto,
    ip?: string,
  ) {
    const existing = await this.findTenantUser(user.tenantId, id);

    if (!dto.password && !dto.pin) {
      throw new AppException(400, 'NO_FIELDS', 'Provide a password or a pin');
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.password) {
      data.passwordHash = await hashSecret(dto.password);
    }
    if (dto.pin) {
      data.pinHash = await hashSecret(dto.pin);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data });
      if (dto.password) {
        // Existing sessions must not survive a password reset.
        await tx.session.updateMany({
          where: { subjectType: 'user', subjectId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.log(
        {
          tenantId: user.tenantId,
          actorType: 'user',
          actorId: user.id,
          action: 'user.credentials_update',
          entity: 'user',
          entityId: id,
          newData: {
            password_changed: Boolean(dto.password),
            pin_changed: Boolean(dto.pin),
            username: existing.username,
          },
          ip: ip ?? null,
        },
        tx,
      );
    });

    return {
      id,
      password_changed: Boolean(dto.password),
      pin_changed: Boolean(dto.pin),
    };
  }

  private async findTenantUser(tenantId: string, id: string): Promise<User> {
    const staff = await this.prisma.user.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!staff) {
      throw new AppException(404, 'USER_NOT_FOUND', 'User not found');
    }
    return staff;
  }

  /** Managers may only read staff who share at least one of their stores. */
  private async findOneInScope(user: AuthenticatedUser, id: string): Promise<User> {
    const staff = await this.findTenantUser(user.tenantId, id);
    if (user.role === 'owner') {
      return staff;
    }

    const scope = await accessibleStoreIds(this.prisma, user);
    const shared = await this.prisma.userStore.findFirst({
      where: {
        tenantId: user.tenantId,
        userId: id,
        storeId: { in: scope },
      },
      select: { id: true },
    });
    if (!shared) {
      throw new AppException(404, 'USER_NOT_FOUND', 'User not found');
    }
    return staff;
  }
}

function storeIds(user: UserWithStores): string[] {
  return user.stores.map((link) => link.storeId);
}
