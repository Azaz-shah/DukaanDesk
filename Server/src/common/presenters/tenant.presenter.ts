import { Plan, Subscription, Tenant } from '@prisma/client';

export function presentTenant(tenant: Tenant) {
  return {
    id: tenant.id,
    business_name: tenant.businessName,
    business_type: tenant.businessType,
    owner_name: tenant.ownerName,
    email: tenant.email,
    phone: tenant.phone,
    address: tenant.address,
    city: tenant.city,
    country: tenant.country,
    currency: tenant.currency,
    timezone: tenant.timezone,
    tax_number: tenant.taxNumber,
    status: tenant.status,
    created_at: tenant.createdAt.toISOString(),
  };
}

export function presentSubscription(
  subscription: Subscription & { plan?: Plan | null },
) {
  return {
    status: subscription.status,
    plan_id: subscription.planId,
    plan_code: subscription.plan?.code ?? null,
    plan_name: subscription.plan?.name ?? null,
    trial_ends_at: subscription.trialEndsAt
      ? subscription.trialEndsAt.toISOString()
      : null,
    period_start: subscription.periodStart.toISOString(),
    period_end: subscription.periodEnd.toISOString(),
  };
}
