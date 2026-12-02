import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedDevice } from '../types/authenticated-device';

/** Injects the device resolved by the DeviceAuthGuard. */
export const CurrentDevice = createParamDecorator(
  (data: keyof AuthenticatedDevice | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ device?: AuthenticatedDevice }>();
    return data ? request.device?.[data] : request.device;
  },
);
