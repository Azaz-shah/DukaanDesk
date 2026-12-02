import { Store, StoreSetting } from '@prisma/client';

export function presentStore(store: Store) {
  return {
    id: store.id,
    name: store.name,
    code: store.code,
    phone: store.phone,
    address: store.address,
    city: store.city,
    is_active: store.isActive,
    created_at: store.createdAt.toISOString(),
    updated_at: store.updatedAt.toISOString(),
  };
}

export function presentStoreSettings(settings: StoreSetting) {
  return {
    store_id: settings.storeId,
    receipt_header: settings.receiptHeader,
    receipt_footer: settings.receiptFooter,
    logo_url: settings.logoUrl,
    paper_width: settings.paperWidth,
    tax_inclusive: settings.taxInclusive,
    allow_negative_stock: settings.allowNegativeStock,
    // Decimal is returned as a plain number ("10.50" -> 10.5); the column keeps 2 dp.
    max_cashier_discount_pct: Number(settings.maxCashierDiscountPct),
    updated_at: settings.updatedAt.toISOString(),
  };
}
