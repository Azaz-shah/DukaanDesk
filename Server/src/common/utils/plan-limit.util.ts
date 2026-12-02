import { Prisma, SubscriptionStatus } from '@prisma/client';
import { AppException } from '../errors/app.exception';

type Client = Prisma.TransactionClient;

export interface TenantPlanLimits {
  planCode: string;
  maxStores: number;
  maxUsers: number;
  maxDevices: number;
  status: SubscriptionStatus | null;
}

const BLOCKED_STATUSES: SubscriptionStatus[] = ['expired', 'cancelled'];

/**
 * Reads the plan limits of a tenant. Run it inside the same transaction that
 * creates the resource so a limit cannot be passed by two concurrent requests.
 */
export async function loadTenantPlan(
  client: Client,
  tenantId: string,
): Promise<TenantPlanLimits> {
  const subscription = await client.subscription.findUnique({
    where: { tenantId },
    include: { plan: true },
  });

  if (subscription) {
    return {
      planCode: subscription.plan.code,
      maxStores: subscription.plan.maxStores,
      maxUsers: subscription.plan.maxUsers,
      maxDevices: subscription.plan.maxDevices,
      status: subscription.status,
    };
  }

  // No subscription row yet: fall back to the cheapest active plan.
  const plan = await client.plan.findFirst({
    where: { isActive: true },
    orderBy: { priceMinor: 'asc' },
  });

  if (!plan) {
    throw new AppException(
      403,
      'NO_PLAN',
      'No subscription plan is configured for this business',
    );
  }

  return {
    planCode: plan.code,
    maxStores: plan.maxStores,
    maxUsers: plan.maxUsers,
    maxDevices: plan.maxDevices,
    status: null,
  };
}

export function assertSubscriptionUsable(limits: TenantPlanLimits): void {
  if (limits.status && BLOCKED_STATUSES.includes(limits.status)) {
    throw new AppException(
      403,
      'SUBSCRIPTION_INACTIVE',
      'The subscription of this business has ended. Renew it to continue.',
    );
  }
}

export function assertStoreLimit(limits: TenantPlanLimits, current: number): void {
  if (current >= limits.maxStores) {
    throw new AppException(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${limits.planCode} plan allows ${limits.maxStores} store(s)`,
      [{ field: 'stores', issue: `limit ${limits.maxStores} reached` }],
    );
  }
}

export function assertDeviceLimit(limits: TenantPlanLimits, current: number): void {
  if (current >= limits.maxDevices) {
    throw new AppException(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${limits.planCode} plan allows ${limits.maxDevices} device(s)`,
      [{ field: 'devices', issue: `limit ${limits.maxDevices} reached` }],
    );
  }
}

export function assertUserLimit(limits: TenantPlanLimits, current: number): void {
  if (current >= limits.maxUsers) {
    throw new AppException(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${limits.planCode} plan allows ${limits.maxUsers} user(s)`,
      [{ field: 'users', issue: `limit ${limits.maxUsers} reached` }],
    );
  }
}
