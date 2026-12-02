import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { sha256 } from '../utils/hash.util';
import { AppException } from '../errors/app.exception';
import { AuthenticatedDevice } from '../types/authenticated-device';
import { PrismaService } from '../../prisma/prisma.service';

interface DeviceRequest {
  headers: Record<string, string | string[] | undefined>;
  device?: AuthenticatedDevice;
}

/**
 * Authenticates device routes with the credential returned once by
 * POST /devices/activate. The credential is sent as `Authorization: Bearer
 * <credential>` (or `X-Device-Credential`) and only its SHA-256 hash is stored.
 */
@Injectable()
export class DeviceAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<DeviceRequest>();
    const credential = readCredential(request);

    if (!credential) {
      throw new AppException(
        401,
        'DEVICE_CREDENTIAL_REQUIRED',
        'A device credential is required for this route',
      );
    }

    const device = await this.prisma.device.findUnique({
      where: { credentialHash: sha256(credential) },
      select: {
        id: true,
        tenantId: true,
        storeId: true,
        deviceCode: true,
        name: true,
        status: true,
        deletedAt: true,
      },
    });

    if (!device || device.deletedAt) {
      throw new AppException(
        401,
        'INVALID_DEVICE_CREDENTIAL',
        'The device credential is invalid',
      );
    }

    if (device.status !== 'active') {
      throw new AppException(
        403,
        'DEVICE_BLOCKED',
        'This device is blocked. Contact the business owner.',
      );
    }

    request.device = {
      id: device.id,
      tenantId: device.tenantId,
      storeId: device.storeId,
      deviceCode: device.deviceCode,
      name: device.name,
      status: device.status,
    };
    return true;
  }
}

function readCredential(request: DeviceRequest): string {
  const header = request.headers['x-device-credential'];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  if (fromHeader?.trim()) {
    return fromHeader.trim();
  }

  const authorization = request.headers.authorization;
  if (typeof authorization !== 'string') {
    return '';
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match ? match[1].trim() : '';
}
