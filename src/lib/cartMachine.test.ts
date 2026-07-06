import { describe, it, expect } from "vitest";
import { send, canCheckout } from "./cartMachine";

describe("cart finite state machine", () => {
  it("blocks checkout structurally while an offline add is pending", () => {
    let state = send("idle", { type: "ADD_OFFLINE" });
    expect(state).toBe("itemQueuedOffline");
    expect(canCheckout(state)).toBe(false);

    // Attempting to start checkout while offline-queued does NOT produce
    // "checkingOut" — the transition table has no such edge, so it routes
    // to "checkoutBlocked" instead. This is enforced by the table itself,
    // not by a component choosing to disable a button.
    state = send(state, { type: "START_CHECKOUT" });
    expect(state).toBe("checkoutBlocked");
    expect(canCheckout(state)).toBe(false);
  });

  it("only allows checkout after sync completes", () => {
    let state = send("idle", { type: "ADD_OFFLINE" });
    state = send(state, { type: "RECONNECT" });
    expect(state).toBe("syncing");
    expect(canCheckout(state)).toBe(false);

    state = send(state, { type: "SYNC_COMPLETE", remaining: 0 });
    expect(state).toBe("readyToCheckout");
    expect(canCheckout(state)).toBe(true);

    state = send(state, { type: "START_CHECKOUT" });
    expect(state).toBe("checkingOut");
  });

  it("ignores illegal transitions instead of throwing", () => {
    const state = send("checkoutComplete", { type: "ADD_OFFLINE" });
    // No edge for ADD_OFFLINE from checkoutComplete in the table -> no-op
    expect(state).toBe("checkoutComplete");
  });
});
