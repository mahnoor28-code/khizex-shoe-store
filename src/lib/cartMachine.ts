/**
 * Hand-rolled finite state machine for the cart/checkout flow.
 *
 *                     ┌────────────┐
 *        ADD_ONLINE   │            │
 *      ┌───────────── │    idle    │◀──────────────────────┐
 *      │               └────────────┘                        │
 *      │                     │ ADD_OFFLINE                    │ CHECKOUT_SUCCESS
 *      ▼                     ▼                                │
 * ┌────────────┐    ┌────────────────────┐   RECONNECT  ┌───────────────┐
 * │readyToCheckout│  │ itemQueuedOffline  │ ───────────▶ │    syncing    │
 * └────────────┘    └────────────────────┘               └───────────────┘
 *      │  START_CHECKOUT              ▲                          │
 *      ▼                              │ ADD_OFFLINE (again)       │ SYNC_COMPLETE
 * ┌────────────┐                      └──────────────────────────┤
 * │ checkingOut │                                                 ▼
 * └────────────┘                                          ┌───────────────┐
 *      │ CHECKOUT_FAIL                                     │readyToCheckout│
 *      ▼                                                   └───────────────┘
 * ┌──────────────────┐
 * │ checkoutBlocked   │  (also entered directly from itemQueuedOffline
 * └──────────────────┘   if the user tries START_CHECKOUT while offline)
 *
 * Invariant enforced here, not by a disabled button in a component:
 * `canCheckout(state)` is false for every state except `readyToCheckout`.
 * The Checkout button calls `send()`; `send()` itself refuses to produce
 * a `checkingOut` state unless the current state is `readyToCheckout`.
 * A caller cannot "sneak past" this by hiding/disabling UI differently —
 * the transition table is the single source of truth.
 */

export type CartMachineState =
  | "idle"
  | "itemQueuedOffline"
  | "syncing"
  | "readyToCheckout"
  | "checkingOut"
  | "checkoutBlocked"
  | "checkoutComplete";

export type CartMachineEvent =
  | { type: "ADD_ONLINE" }
  | { type: "ADD_OFFLINE" }
  | { type: "RECONNECT" }
  | { type: "SYNC_COMPLETE"; remaining: number }
  | { type: "SYNC_FAILED" }
  | { type: "START_CHECKOUT" }
  | { type: "CHECKOUT_SUCCESS" }
  | { type: "CHECKOUT_FAIL" }
  | { type: "RESET" };

type TransitionMap = {
  [S in CartMachineState]?: {
    [E in CartMachineEvent["type"]]?: CartMachineState;
  };
};

// The transition table IS the spec. Anything not listed here is an
// illegal transition and is simply ignored (state does not change).
const transitions: TransitionMap = {
  idle: {
    ADD_ONLINE: "readyToCheckout",
    ADD_OFFLINE: "itemQueuedOffline",
    START_CHECKOUT: "checkoutBlocked" // nothing in cart yet
  },
  itemQueuedOffline: {
    ADD_OFFLINE: "itemQueuedOffline",
    ADD_ONLINE: "itemQueuedOffline", // still blocked: other items still pending
    RECONNECT: "syncing",
    START_CHECKOUT: "checkoutBlocked" // <-- the structural block
  },
  syncing: {
    SYNC_COMPLETE: "readyToCheckout",
    SYNC_FAILED: "itemQueuedOffline",
    ADD_OFFLINE: "syncing", // new offline add arrives mid-sync; stay non-checkoutable
    START_CHECKOUT: "checkoutBlocked"
  },
  readyToCheckout: {
    ADD_ONLINE: "readyToCheckout",
    ADD_OFFLINE: "itemQueuedOffline",
    START_CHECKOUT: "checkingOut"
  },
  checkingOut: {
    CHECKOUT_SUCCESS: "checkoutComplete",
    CHECKOUT_FAIL: "readyToCheckout",
    ADD_OFFLINE: "checkingOut" // can't be interrupted mid-flight; resolve first
  },
  checkoutBlocked: {
    RECONNECT: "syncing",
    ADD_OFFLINE: "checkoutBlocked",
    ADD_ONLINE: "checkoutBlocked",
    SYNC_COMPLETE: "readyToCheckout"
  },
  checkoutComplete: {
    RESET: "idle"
  }
};

export function send(current: CartMachineState, event: CartMachineEvent): CartMachineState {
  const next = transitions[current]?.[event.type];
  return next ?? current; // illegal transitions are no-ops, never a crash
}

/** The single predicate the UI is allowed to use to decide checkout eligibility. */
export function canCheckout(state: CartMachineState): boolean {
  return state === "readyToCheckout";
}

export function isBlockedBySync(state: CartMachineState): boolean {
  return state === "itemQueuedOffline" || state === "syncing" || state === "checkoutBlocked";
}
