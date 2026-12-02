import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Store, Tenant, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { MailService } from '../../mail/mail.service';
import { AppException } from '../../common/errors/app.exception';
import {
  AccessTokenPayload,
  AuthenticatedUser,
} from '../../common/types/authenticated-user';
import { presentTenant } from '../../common/presenters/tenant.presenter';
import { presentStore } from '../../common/presenters/store.presenter';
import { presentUser } from '../../common/presenters/user.presenter';
import { addDays, addMinutes, envInt } from '../../common/utils/app-error.util';
import { hashSecret, randomToken, sha256, verifySecret } from '../../common/utils/hash.util';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './dto/password.dto';

type UserWithContext = User & {
  tenant: Tenant;
  stores: { store: Store }[];
};

interface IssuedTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: 'Bearer';
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  /** POST /auth/register - creates business, owner, first store and trial. */
  async register(dto: RegisterDto, ip?: string) {
    const email = dto.email.toLowerCase();

    const duplicate = await this.prisma.user.findFirst({
      where: { email },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppException(409, 'EMAIL_TAKEN', 'This email is already registered', [
        { field: 'email', issue: 'already registered' },
      ]);
    }

    const plan = await this.prisma.plan.findFirst({
      where: { isActive: true },
      orderBy: { priceMinor: 'asc' },
    });
    if (!plan) {
      throw new AppException(
        500,
        'NO_PLAN_CONFIGURED',
        'No subscription plan is available. Run the database seed.',
      );
    }

    const passwordHash = await hashSecret(dto.password);
    const trialDays = envInt('TRIAL_DAYS', 14);
    const periodStart = new Date();
    const periodEnd = addDays(periodStart, trialDays);

    const user = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          businessName: dto.business_name,
          businessType: dto.business_type,
          ownerName: dto.owner_name,
          email,
          phone: dto.phone,
          address: dto.address ?? null,
          city: dto.city ?? null,
          country: dto.country,
          currency: dto.currency,
          timezone: dto.timezone,
          status: 'trial',
        },
      });

      const store = await tx.store.create({
        data: {
          tenantId: tenant.id,
          name: dto.store_name,
          code: dto.store_code,
          phone: dto.phone,
          address: dto.address ?? null,
          city: dto.city ?? null,
        },
      });

      await tx.storeSetting.create({ data: { tenantId: tenant.id, storeId: store.id } });

      const owner = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name: dto.owner_name,
          email,
          phone: dto.phone,
          username: email,
          passwordHash,
          role: 'owner',
        },
      });

      await tx.userStore.create({
        data: { tenantId: tenant.id, userId: owner.id, storeId: store.id },
      });

      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          planId: plan.id,
          status: 'trial',
          trialEndsAt: periodEnd,
          periodStart,
          periodEnd,
        },
      });

      await this.audit.log(
        {
          tenantId: tenant.id,
          actorType: 'user',
          actorId: owner.id,
          action: 'tenant.register',
          entity: 'tenant',
          entityId: tenant.id,
          newData: {
            business_name: tenant.businessName,
            store_code: store.code,
            plan_code: plan.code,
          },
          ip: ip ?? null,
        },
        tx,
      );

      return owner;
    });

    const full = await this.loadUserContext(user.id);
    return this.buildSession(full, null);
  }

  /** POST /auth/login - store user login, owner username is the email. */
  async login(dto: LoginDto, ip?: string) {
    const identifier = dto.username.trim();
    const candidates = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        tenant: { deletedAt: null, status: { in: ['trial', 'active'] } },
        OR: [
          { email: { equals: identifier, mode: 'insensitive' } },
          { username: { equals: identifier, mode: 'insensitive' } },
        ],
      },
      include: { tenant: true, stores: { include: { store: true } } },
    });

    const matches: UserWithContext[] = [];
    for (const candidate of candidates) {
      if (await verifySecret(candidate.passwordHash, dto.password)) {
        matches.push(candidate);
      }
    }

    if (matches.length === 0) {
      throw new AppException(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }
    if (matches.length > 1) {
      throw new AppException(
        409,
        'AMBIGUOUS_USERNAME',
        'This username exists in more than one business. Sign in with the email address.',
      );
    }

    const user = matches[0];

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const payload = await this.buildSession(user, dto.device_id ?? null);

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'user',
      actorId: user.id,
      deviceId: dto.device_id ?? null,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
      ip: ip ?? null,
    });

    return payload;
  }

  /** POST /auth/refresh - rotates the refresh token. */
  async refresh(rawToken: string): Promise<IssuedTokens> {
    const tokenHash = sha256(rawToken);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
    });

    if (
      !session ||
      session.subjectType !== 'user' ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppException(
        401,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is invalid or has expired',
      );
    }

    const user = await this.loadUserContext(session.subjectId);
    const nextToken = token();

    const rotated = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count === 0) {
        return false;
      }
      await tx.session.create({
        data: {
          subjectType: 'user',
          subjectId: user.id,
          tenantId: user.tenantId,
          deviceId: session.deviceId,
          refreshTokenHash: sha256(nextToken),
          expiresAt: refreshExpiry(),
        },
      });
      return true;
    });

    if (!rotated) {
      throw new AppException(
        401,
        'INVALID_REFRESH_TOKEN',
        'The refresh token has already been used',
      );
    }

    return {
      access_token: await this.signAccessToken(user),
      refresh_token: nextToken,
      expires_in: accessTokenSeconds(this.config),
      token_type: 'Bearer',
    };
  }

  /** POST /auth/logout - revokes the session; safe to call twice. */
  async logout(rawToken: string): Promise<{ logged_out: boolean }> {
    const result = await this.prisma.session.updateMany({
      where: { refreshTokenHash: sha256(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { logged_out: result.count > 0 };
  }

  /** GET /auth/me - profile, tenant and permitted stores. */
  async me(user: AuthenticatedUser) {
    const full = await this.loadUserContext(user.id);
    return {
      user: presentUser(full),
      tenant: presentTenant(full.tenant),
      stores: full.stores.map((link) => presentStore(link.store)),
    };
  }

  /** POST /auth/change-password - ends every session after the change. */
  async changePassword(user: AuthenticatedUser, dto: ChangePasswordDto) {
    const record = await this.prisma.user.findFirst({
      where: { id: user.id, tenantId: user.tenantId, deletedAt: null },
    });
    if (!record) {
      throw new AppException(404, 'USER_NOT_FOUND', 'User not found');
    }

    if (!(await verifySecret(record.passwordHash, dto.current_password))) {
      throw new AppException(
        400,
        'INVALID_PASSWORD',
        'The current password is not correct',
        [{ field: 'current_password', issue: 'does not match' }],
      );
    }

    if (dto.current_password === dto.new_password) {
      throw new AppException(400, 'SAME_PASSWORD', 'Choose a password you have not used here', [
        { field: 'new_password', issue: 'must differ from the current password' },
      ]);
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.id },
        data: { passwordHash: await hashSecret(dto.new_password) },
      }),
      this.prisma.session.updateMany({
        where: { subjectType: 'user', subjectId: record.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'user',
      actorId: user.id,
      action: 'auth.change_password',
      entity: 'user',
      entityId: user.id,
    });

    return { changed: true };
  }

  /** POST /auth/forgot-password - same reply for every address. */
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const message = 'If this email belongs to an account, a reset link has been sent';
    const email = dto.email.toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null, isActive: true },
      select: { id: true },
    });

    if (user) {
      const token = randomToken(32);
      const expiresAt = addMinutes(new Date(), envInt('PASSWORD_RESET_EXPIRES_MINUTES', 30));

      await this.prisma.$transaction([
        this.prisma.passwordReset.updateMany({
          where: { subjectType: 'user', subjectId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        this.prisma.passwordReset.create({
          data: {
            subjectType: 'user',
            subjectId: user.id,
            tokenHash: sha256(token),
            expiresAt,
          },
        }),
      ]);

      await this.mail.sendPasswordReset(email, token);
    }

    return { message };
  }

  /** POST /auth/reset-password - consumes the reset token once. */
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const reset = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: sha256(dto.token) },
    });

    if (
      !reset ||
      reset.subjectType !== 'user' ||
      reset.usedAt ||
      reset.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppException(
        400,
        'INVALID_RESET_TOKEN',
        'This reset link is invalid or has expired',
        [{ field: 'token', issue: 'invalid or expired' }],
      );
    }

    const passwordHash = await hashSecret(dto.new_password);

    const applied = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordReset.updateMany({
        where: { id: reset.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count === 0) {
        return false;
      }
      await tx.user.update({ where: { id: reset.subjectId }, data: { passwordHash } });
      await tx.session.updateMany({
        where: { subjectType: 'user', subjectId: reset.subjectId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return true;
    });

    if (!applied) {
      throw new AppException(
        400,
        'INVALID_RESET_TOKEN',
        'This reset link has already been used',
        [{ field: 'token', issue: 'already used' }],
      );
    }

    await this.audit.log({
      actorType: 'user',
      actorId: reset.subjectId,
      action: 'auth.reset_password',
      entity: 'user',
      entityId: reset.subjectId,
    });

    return { message: 'Password updated. Please sign in.' };
  }

  private async loadUserContext(userId: string): Promise<UserWithContext> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        tenant: true,
        stores: { include: { store: true }, orderBy: { createdAt: 'asc' } },
      },
    });

    if (!user || !user.isActive) {
      throw new AppException(401, 'ACCOUNT_DISABLED', 'This account is no longer active');
    }
    if (user.tenant.deletedAt || user.tenant.status === 'suspended' || user.tenant.status === 'cancelled') {
      throw new AppException(
        403,
        'TENANT_INACTIVE',
        'This business account is not active. Contact support.',
      );
    }

    return { ...user, stores: user.stores.filter((link) => !link.store.deletedAt) };
  }

  private async buildSession(user: UserWithContext, deviceId: string | null) {
    const tokens = await this.issueTokens(user, deviceId);
    const storeIds = user.stores.map((link) => link.store.id);

    return {
      ...tokens,
      user: {
        ...presentUser(user),
        tenant_id: user.tenantId,
      },
      tenant: presentTenant(user.tenant),
      stores: user.stores.map((link) => presentStore(link.store)),
      store_ids: storeIds,
    };
  }

  private async issueTokens(user: User, deviceId: string | null): Promise<IssuedTokens> {
    const refresh_token = randomToken(48);
    await this.prisma.session.create({
      data: {
        subjectType: 'user',
        subjectId: user.id,
        tenantId: user.tenantId,
        deviceId,
        refreshTokenHash: sha256(refresh_token),
        expiresAt: refreshExpiry(),
      },
    });

    return {
      access_token: await this.signAccessToken(user),
      refresh_token,
      expires_in: accessTokenSeconds(this.config),
      token_type: 'Bearer',
    };
  }

  private signAccessToken(user: User): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      tid: user.tenantId,
      role: user.role,
      typ: 'access',
    };
    return this.jwt.signAsync(payload);
  }
}

function token(): string {
  return randomToken(48);
}

function refreshExpiry(): Date {
  return addDays(new Date(), envInt('REFRESH_TOKEN_EXPIRES_DAYS', 30));
}

function accessTokenSeconds(config: ConfigService): number {
  return Number(config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? 900);
}
