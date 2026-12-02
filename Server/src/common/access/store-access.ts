import { Prisma, Store } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../errors/app.exception';
import { AuthenticatedUser } from '../types/authenticated-user';

/**
 * Store ids the current user may see. Owners see every store of the tenant,
 * managers and cashiers only the stores assigned through user_stores.
 */
export async function accessibleStoreIds(
  prisma: PrismaService,
  user: AuthenticatedUser,
): Promise<string[]> {
  if (user.role === 'owner') {
    const stores = await prisma.store.findMany({
      where: { tenantId: user.tenantId, deletedAt: null },
      select: { id: true },
    });
    return stores.map((store) => store.id);
  }

  const links = await prisma.userStore.findMany({
    where: { tenantId: user.tenantId, userId: user.id, store: { deletedAt: null } },
    select: { storeId: true },
  });
  return links.map((link) => link.storeId);
}

/**
 * Loads a store that belongs to the caller's tenant and is permitted to them.
 * Returns 404 for another tenant's store so ids cannot be probed.
 */
export async function requirePermittedStore(
  prisma: PrismaService,
  user: AuthenticatedUser,
  storeId: string,
): Promise<Store> {
  const store = await prisma.store.findFirst({
    where: { id: storeId, tenantId: user.tenantId, deletedAt: null },
  });

  if (!store) {
    throw new AppException(404, 'STORE_NOT_FOUND', 'Store not found');
  }

  if (user.role !== 'owner') {
    const link = await prisma.userStore.findFirst({
      where: { tenantId: user.tenantId, userId: user.id, storeId },
      select: { id: true },
    });
    if (!link) {
      throw new AppException(
        403,
        'STORE_NOT_PERMITTED',
        'You do not have access to this store',
      );
    }
  }

  return store;
}

/** Validates a list of store ids all belong to the tenant's live stores. */
export async function requireTenantStores(
  prisma: PrismaService | Prisma.TransactionClient,
  tenantId: string,
  storeIds: string[],
): Promise<string[]> {
  const unique = [...new Set(storeIds)];
  const found = await prisma.store.findMany({
    where: { id: { in: unique }, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (found.length !== unique.length) {
    throw new AppException(
      400,
      'INVALID_STORE',
      'One or more store_ids are not valid stores of this business',
      [{ field: 'store_ids', issue: 'unknown or removed store' }],
    );
  }
  return unique;
}
