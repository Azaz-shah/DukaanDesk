import { Plan, SubscriptionPayment } from '@prisma/client';

/** Money stays in minor units; Number is safe for plan prices. */
export function presentPlan(plan: Plan) {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    price_minor: Number(plan.priceMinor),
    currency: plan.currency,
    billing_cycle: plan.billingCycle,
    max_stores: plan.maxStores,
    max_devices: plan.maxDevices,
    max_users: plan.maxUsers,
    offline_days: plan.offlineDays,
    grace_days: plan.graceDays,
    features: plan.features ?? null,
    is_active: plan.isActive,
  };
}

export function presentPayment(
  payment: SubscriptionPayment & { plan?: Plan | null },
) {
  return {
    id: payment.id,
    plan_id: payment.planId,
    plan_code: payment.plan?.code ?? null,
    amount_minor: Number(payment.amountMinor),
    currency: payment.currency,
    method: payment.method,
    reference: payment.reference,
    status: payment.status,
    paid_at: payment.paidAt.toISOString(),
    period_start: payment.periodStart ? payment.periodStart.toISOString() : null,
    period_end: payment.periodEnd ? payment.periodEnd.toISOString() : null,
    notes: payment.notes,
    rejection_reason: payment.rejectionReason,
    created_at: payment.createdAt.toISOString(),
  };
}
