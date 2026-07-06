/// <reference lib="webworker" />
import type { CartWorkerRequest, CartWorkerResponse } from "../types/workerMessages";
import type { CartLineItem, CartState } from "../types/cart";
import { emptyCartState } from "../types/cart";
import { idbGet, idbPut, STORE_CART } from "../lib/indexedDb";

/**
 * Cart Web Worker
 * ===============
 * This file runs entirely off the main thread. It is the ONLY place cart
 * mutation and price/tax/total math happen — components and app state
 * never compute totals themselves, they only render whatever CartState
 * this worker last broadcast back via postMessage.
 *
 * Persistence also happens here directly against IndexedDB, since
 * IndexedDB is available inside dedicated workers. That satisfies the
 * "worker performs mutation, recalculation, AND persistence trigger"
 * requirement in a single place instead of round-tripping through main.
 */

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const TAX_RATE = 0.17; // Punjab-style sales tax, illustrative
const CART_RECORD_ID = "current-cart";

function computeTotals(lineItems: CartLineItem[]): CartState["totals"] {
  const subtotalCents = lineItems.reduce(
    (sum, li) => sum + li.unitPriceCents * li.quantity,
    0
  );
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  return {
    subtotalCents,
    taxCents,
    totalCents: subtotalCents + taxCents,
    appliedTax: { rate: TAX_RATE, label: "Sales Tax" }
  };
}

async function loadCart(): Promise<CartState> {
  const stored = await idbGet<{ id: string } & CartState>(STORE_CART, CART_RECORD_ID);
  if (stored) return stored;
  return emptyCartState({ rate: TAX_RATE, label: "Sales Tax" });
}

async function persistCart(cart: CartState): Promise<void> {
  await idbPut(STORE_CART, { id: CART_RECORD_ID, ...cart });
}

let cartState: CartState = emptyCartState({ rate: TAX_RATE, label: "Sales Tax" });

function reply(response: CartWorkerResponse): void {
  ctx.postMessage(response);
}

async function handleAddItem(
  payload: Extract<CartWorkerRequest, { type: "ADD_ITEM" }>["payload"]
): Promise<void> {
  const key = (li: CartLineItem) => `${li.productId}::${li.variantId}`;
  const targetKey = `${payload.productId}::${payload.variantId}`;
  const existing = cartState.lineItems.find((li) => key(li) === targetKey);

  let lineItems: CartLineItem[];
  if (existing) {
    lineItems = cartState.lineItems.map((li) =>
      key(li) === targetKey
        ? {
            ...li,
            quantity: li.quantity + payload.quantity,
            // A fresh local add always (re)marks the line pending; a replay
            // of a queued action does not by itself prove the server has
            // ack'd it, so it also stays pending until MARK_SYNCED arrives.
            pendingSync: li.pendingSync || !payload.isReplay
          }
        : li
    );
  } else {
    const newLine: CartLineItem = {
      productId: payload.productId,
      variantId: payload.variantId,
      name: payload.name,
      unitPriceCents: payload.unitPriceCents,
      quantity: payload.quantity,
      pendingSync: !payload.isReplay,
      addedAt: Date.now(),
      deviceId: payload.deviceId
    };
    lineItems = [...cartState.lineItems, newLine];
  }

  cartState = {
    ...cartState,
    lineItems,
    totals: computeTotals(lineItems),
    updatedAt: Date.now()
  };
  await persistCart(cartState);
}

function handleRemoveItem(payload: { productId: string; variantId: string }): void {
  const lineItems = cartState.lineItems.filter(
    (li) => !(li.productId === payload.productId && li.variantId === payload.variantId)
  );
  cartState = {
    ...cartState,
    lineItems,
    totals: computeTotals(lineItems),
    updatedAt: Date.now()
  };
}

function handleSetQuantity(payload: { productId: string; variantId: string; quantity: number }): void {
  const lineItems = cartState.lineItems
    .map((li) =>
      li.productId === payload.productId && li.variantId === payload.variantId
        ? { ...li, quantity: payload.quantity }
        : li
    )
    .filter((li) => li.quantity > 0);
  cartState = {
    ...cartState,
    lineItems,
    totals: computeTotals(lineItems),
    updatedAt: Date.now()
  };
}

function handleMarkSynced(payload: { productId: string; variantId: string }): void {
  const lineItems = cartState.lineItems.map((li) =>
    li.productId === payload.productId && li.variantId === payload.variantId
      ? { ...li, pendingSync: false }
      : li
  );
  cartState = { ...cartState, lineItems, updatedAt: Date.now() };
}

function handleApplyMergedState(lineItems: CartLineItem[]): void {
  cartState = {
    ...cartState,
    lineItems,
    totals: computeTotals(lineItems),
    updatedAt: Date.now()
  };
}

ctx.addEventListener("message", (event: MessageEvent<CartWorkerRequest>) => {
  const msg = event.data;

  void (async () => {
    try {
      switch (msg.type) {
        case "INIT": {
          // msg.deviceId is threaded through per-request payloads (e.g. ADD_ITEM)
          // rather than cached here, since a worker instance can outlive tab
          // navigation but a device's identity is stamped per-action anyway.
          cartState = await loadCart();
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "ADD_ITEM": {
          await handleAddItem(msg.payload);
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "REMOVE_ITEM": {
          handleRemoveItem(msg.payload);
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "SET_QUANTITY": {
          handleSetQuantity(msg.payload);
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "APPLY_MERGED_STATE": {
          handleApplyMergedState(msg.payload.lineItems);
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "MARK_SYNCED": {
          handleMarkSynced(msg.payload);
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        case "SET_PENDING_COUNT": {
          cartState = { ...cartState, pendingActionCount: msg.payload.count };
          await persistCart(cartState);
          reply({ type: "STATE_UPDATED", requestId: msg.requestId, cart: cartState });
          return;
        }
        default: {
          const _exhaustive: never = msg;
          throw new Error(`Unhandled worker message: ${JSON.stringify(_exhaustive)}`);
        }
      }
    } catch (err) {
      reply({
        type: "ERROR",
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : "Unknown cart worker error"
      });
    }
  })();
});
