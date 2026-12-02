import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessTokenPayload, AuthenticatedUser } from '../../common/types/authenticated-user';
import { AppException } from '../../common/errors/app.exception';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = config.get<string>('JWT_ACCESS_SECRET');
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub || payload.typ !== 'access') {
      throw new UnauthorizedException('Invalid access token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        tenantId: true,
        role: true,
        name: true,
        email: true,
        isActive: true,
        deletedAt: true,
        tenant: { select: { status: true, deletedAt: true } },
      },
    });

    if (!user || user.deletedAt || !user.isActive) {
      throw new AppException(401, 'ACCOUNT_DISABLED', 'This account is no longer active');
    }
    if (
      user.tenant.deletedAt ||
      user.tenant.status === 'suspended' ||
      user.tenant.status === 'cancelled'
    ) {
      throw new AppException(
        403,
        'TENANT_INACTIVE',
        'This business account is not active. Contact support.',
      );
    }

    return {
      id: user.id,
      tenantId: user.tenantId,
      role: user.role,
      name: user.name,
      email: user.email,
    };
  }
}
