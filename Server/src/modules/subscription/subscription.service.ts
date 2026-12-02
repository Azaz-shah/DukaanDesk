import { Injectable } from '@nestjs/common';
import { PaginationDto, toPaginationSlice } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AppException } from '../../common/errors/app.exception';
import { PaginatedResult } from '../../common/http/paginated-result';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { presentSubscription } from '../../common/presenters/tenant.presenter';
import { presentPayment, presentPlan } from '../../common/presenters/subscription.presenter';
import { SubmitPaymentDto } from './dto/subscription.dto';

@Injectable()
export class SubscriptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** GET /subscription - plan, expiry and current usage. */
  async overview(user: AuthenticatedUser) {
    const [tenant, stores, users, devices] = await this.prisma.$transaction([
      this.prisma.tenant.findUnique({
        where: { id: user.tenantId },
        include: { subscription: { include: { plan: true } } },
      }),
      this.prisma.store.count({ where: { tenantId: user.tenantId, deletedAt: null } }),
      this.prisma.user.count({ where: { tenantId: user.tenantId, deletedAt: null } }),
      this.prisma.device.count({
        where: { tenantId: user.tenantId, deletedAt: null, status: { not: 'removed' } },
      }),
    ]);

    const subscription = tenant?.subscription;
    if (!tenant || !subscription) {
      throw new AppException(
        404,
        'SUBSCRIPTION_NOT_FOUND',
        'This business has no subscription. Contact support.',
      );
    }

    const plan = subscription.plan;
    const boundary =
      subscription.status === 'trial'
        ? (subscription.trialEndsAt ?? subscription.periodEnd)
        : subscription.periodEnd;
    const daysRemaining = Math.max(
      0,
      Math.ceil((boundary.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
    );

    return {
      plan: presentPlan(plan),
      subscription: presentSubscription(subscription),
      usage: { stores, users, devices },
      limits: {
        max_stores: plan.maxStores,
        max_users: plan.maxUsers,
        max_devices: plan.maxDevices,
        offline_days: plan.offlineDays,
        grace_days: plan.graceDays,
      },
      days_remaining: daysRemaining,
      is_active:
        !['suspended', 'cancelled'].includes(tenant.status) &&
        !['expired', 'cancelled'].includes(subscription.status) &&
        boundary.getTime() > Date.now(),
    };
  }

  /** GET /subscription/plans - plans a business can subscribe to. */
  async plans() {
    const plans = await this.prisma.plan.findMany({
      where: { isActive: true },
      orderBy: [{ priceMinor: 'asc' }],
    });
    return plans.map(presentPlan);
  }

  /** GET /subscription/payments - own payment history. */
  async payments(user: AuthenticatedUser, query: PaginationDto) {
    const { page, limit, skip, take } = toPaginationSlice(query);
    const where = { tenantId: user.tenantId, deletedAt: null };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.subscriptionPayment.count({ where }),
      this.prisma.subscriptionPayment.findMany({
        where,
        include: { plan: true },
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
    ]);

    return new PaginatedResult(rows.map(presentPayment), { page, limit, total });
  }

  /** POST /subscription/payments - manual payment awaiting platform verification. */
  async submitPayment(user: AuthenticatedUser, dto: SubmitPaymentDto, ip?: string) {
    const plan = await this.prisma.plan.findFirst({
      where: { id: dto.plan_id, isActive: true },
    });
    if (!plan) {
      throw new AppException(
        422,
        'PLAN_UNAVAILABLE',
        'This plan is not available. Choose one from GET /subscription/plans.',
      );
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: user.tenantId },
    });
    if (!subscription) {
      throw new AppException(
        422,
        'NO_SUBSCRIPTION',
        'This business has no subscription to pay for. Contact support.',
      );
    }

    const duplicate = await this.prisma.subscriptionPayment.findFirst({
      where: { method: dto.method, reference: dto.reference },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppException(
        409,
        'PAYMENT_REFERENCE_TAKEN',
        'A payment with this reference has already been submitted',
        [{ field: 'reference', issue: 'already submitted' }],
      );
    }

    const payment = await this.prisma.subscriptionPayment.create({
      data: {
        tenantId: user.tenantId,
        subscriptionId: subscription.id,
        planId: plan.id,
        amountMinor: BigInt(dto.amount_minor),
        currency: plan.currency,
        method: dto.method,
        reference: dto.reference,
        status: 'pending',
        paidAt: new Date(dto.paid_at),
        notes: dto.notes ?? null,
      },
      include: { plan: true },
    });

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'user',
      actorId: user.id,
      action: 'billing.payment_submit',
      entity: 'subscription_payment',
      entityId: payment.id,
      newData: {
        plan_code: plan.code,
        amount_minor: dto.amount_minor,
        method: dto.method,
        reference: dto.reference,
        status: payment.status,
      },
      ip: ip ?? null,
    });

    return presentPayment(payment);
  }
}
