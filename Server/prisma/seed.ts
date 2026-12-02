import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Seeds the plans. Every new business is subscribed to the cheapest active plan
 * (Starter) on registration, so the plan limits used by POST /stores and
 * POST /users exist from day one.
 */
async function main() {
  const starter = await prisma.plan.upsert({
    where: { code: 'STR' },
    update: {},
    create: {
      name: 'Starter',
      code: 'STR',
      priceMinor: 0n,
      currency: 'USD',
      billingCycle: 'monthly',
      maxStores: 2,
      maxDevices: 2,
      maxUsers: 10,
      offlineDays: 7,
      graceDays: 3,
      features: { modules: ['pos', 'inventory', 'basic_reports'] },
      isActive: true,
    },
  });

  const growth = await prisma.plan.upsert({
    where: { code: 'GRW' },
    update: {},
    create: {
      name: 'Growth',
      code: 'GRW',
      priceMinor: 490000n,
      currency: 'USD',
      billingCycle: 'monthly',
      maxStores: 10,
      maxDevices: 25,
      maxUsers: 100,
      offlineDays: 7,
      graceDays: 7,
      features: { modules: ['pos', 'inventory', 'purchases', 'reports'] },
      isActive: true,
    },
  });

  console.log(`Seeded plans ${starter.name} (${starter.code}), ${growth.name} (${growth.code})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
