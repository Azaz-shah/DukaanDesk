import { User } from '@prisma/client';

/** Serializes a staff user. Password and PIN hashes are never returned. */
export function presentUser(user: User, storeIds?: string[]) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    username: user.username,
    role: user.role,
    is_active: user.isActive,
    has_pin: user.pinHash !== null,
    last_login_at: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    created_at: user.createdAt.toISOString(),
    ...(storeIds ? { store_ids: storeIds } : {}),
  };
}
