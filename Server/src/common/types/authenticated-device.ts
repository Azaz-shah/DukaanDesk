import { DeviceStatus } from '@prisma/client';

/**
 * Device context resolved from the device credential. Device routes never use a
 * user access token, and tenant_id always comes from the stored device row.
 */
export interface AuthenticatedDevice {
  id: string;
  tenantId: string;
  storeId: string;
  deviceCode: string;
  name: string;
  status: DeviceStatus;
}
