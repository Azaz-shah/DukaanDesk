import { Device } from '@prisma/client';

/** Serializes a registered POS device. The credential hash is never returned. */
export function presentDevice(device: Device) {
  return {
    id: device.id,
    store_id: device.storeId,
    device_uid: device.deviceUid,
    device_code: device.deviceCode,
    name: device.name,
    platform: device.platform,
    os_version: device.osVersion,
    app_version: device.appVersion,
    status: device.status,
    activated_at: device.activatedAt.toISOString(),
    last_seen_at: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
    last_sync_at: device.lastSyncAt ? device.lastSyncAt.toISOString() : null,
    created_at: device.createdAt.toISOString(),
  };
}
