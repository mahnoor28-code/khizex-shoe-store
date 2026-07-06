import type { CartLineItem } from "../types/cart";

/**
 * Multi-device merge strategy
 * =============================
 * Scenario: a user adds shoes offline on Phone (device A) and, separately,
 * offline on Laptop (device B). Both reconnect and sync to the server.
 *
 * Chosen strategy: TIMESTAMP-ORDERED UNION-MERGE WITH QUANTITY SUMMATION,
 * keyed by (productId + variantId).
 *
 *   1. Union: every distinct (productId, variantId) pair queued on either
 *      device ends up in the merged cart — nothing is silently dropped.
 *   2. Dedup key: (productId, variantId) — NOT productId alone, since size
 *      10 / black and size 9 / white are genuinely different purchases.
 *   3. Conflict resolution when the SAME (productId, variantId) was added
 *      on both devices: quantities are SUMMED, not last-write-wins.
 *   4. Ordering: line items are replayed in ascending `addedAt` timestamp
 *      order, so the resulting cart's item order matches the order a user
 *      would see if they'd added everything from a single device.
 *
 * Why summation over last-write-wins for quantity:
 *   Add-to-cart is an *additive* user intent ("I want another pair"), not
 *   a settings toggle. If Mahnoor adds 1 pair on her phone and 1 more pair
 *   on her laptop while both are offline, she wants 2 pairs when they sync
 *   — not whichever device happened to reconnect last. Last-write-wins is
 *   correct for fields that represent a single current value (e.g. a
 *   shipping-address edit), but wrong for a running count of intent to
 *   purchase. Silently keeping only one device's quantity would look like
 *   a bug ("I added 2, cart shows 1") rather than a deliberate policy.
 *
 * Why not a plain timestamp-ordered replay with no summation:
 *   A pure "replay every ADD_ITEM event against the server in timestamp
 *   order" approach also works and is simpler, and IS what happens under
 *   the hood here for the surviving stream of events. But if we replayed
 *   raw events without first deduplicating, we'd need the *server* cart
 *   worker to also implement the merge math, doubling the surface area
 *   for bugs. Doing the union-merge client-side, then replaying a single
 *   clean set of ADD_ITEM calls, keeps the cart worker's reducer dead
 *   simple: it only ever needs to know how to add or overwrite a line,
 *   never how to arbitrate between two devices.
 *
 * Stock limits: after merging, `capToAvailableStock` should be applied
 * server-side (or against the latest known stock figure) so a merge never
 * produces a cart quantity the store can't fulfill; that's a separate,
 * later concern from the merge itself and is intentionally not conflated
 * with conflict resolution here.
 */

export function mergeLineItems(
  deviceALines: CartLineItem[],
  deviceBLines: CartLineItem[]
): CartLineItem[] {
  const all = [...deviceALines, ...deviceBLines].sort((a, b) => a.addedAt - b.addedAt);

  const merged = new Map<string, CartLineItem>();

  for (const line of all) {
    const key = `${line.productId}::${line.variantId}`;
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, { ...line });
      continue;
    }

    // Same product+variant queued on both devices: sum quantities,
    // keep the EARLIEST addedAt (so ordering reflects first intent),
    // and treat the line as pending until the server confirms the sync.
    merged.set(key, {
      ...existing,
      quantity: existing.quantity + line.quantity,
      pendingSync: existing.pendingSync || line.pendingSync,
      addedAt: Math.min(existing.addedAt, line.addedAt)
    });
  }

  return Array.from(merged.values()).sort((a, b) => a.addedAt - b.addedAt);
}

/** Clamp merged quantities to whatever stock figure the caller has on hand. */
export function capToAvailableStock(
  lines: CartLineItem[],
  stockByVariantId: Record<string, number>
): CartLineItem[] {
  return lines.map((line) => {
    const available = stockByVariantId[line.variantId];
    if (available === undefined) return line;
    return { ...line, quantity: Math.min(line.quantity, Math.max(available, 0)) };
  });
}
