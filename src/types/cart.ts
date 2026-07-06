import type { TaxRule } from "./product";

export interface CartLineItem {
  productId: string;
  variantId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  /** True while this line item is only known locally, not yet ack'd by the server */
  pendingSync: boolean;
  /** Local monotonically-increasing id used for merge/dedup, set at creation time */
  addedAt: number;
  /** Which device/session queued this line, used for multi-device merge diagnostics */
  deviceId: string;
}

export interface CartTotals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  appliedTax: TaxRule;
}

export interface CartState {
  lineItems: CartLineItem[];
  totals: CartTotals;
  /** Count of actions still sitting in the offline queue, unflushed */
  pendingActionCount: number;
  updatedAt: number;
}

export function emptyCartState(tax: TaxRule): CartState {
  return {
    lineItems: [],
    totals: { subtotalCents: 0, taxCents: 0, totalCents: 0, appliedTax: tax },
    pendingActionCount: 0,
    updatedAt: Date.now()
  };
}
