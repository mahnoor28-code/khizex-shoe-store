import React from "react";
import { useCart } from "../context/CartContext";
import { isBlockedBySync } from "../lib/cartMachine";

export default function CartDrawer(): React.ReactElement {
  const { cart, machineState, isOnline, canCheckoutNow, startCheckout, completeCheckout } = useCart();

  const blocked = isBlockedBySync(machineState);

  return (
    <aside className="cart-drawer">
      <h2>Your Cart</h2>

      <div className={`status-banner status-banner--${isOnline ? "online" : "offline"}`}>
        {isOnline ? "● Online" : "○ Offline — actions are queued locally"}
      </div>

      {cart.lineItems.length === 0 ? (
        <p className="cart-drawer__empty">Nothing here yet.</p>
      ) : (
        <ul className="cart-drawer__items">
          {cart.lineItems.map((li) => (
            <li key={`${li.productId}::${li.variantId}`} className="cart-drawer__item">
              <span>{li.name}</span>
              <span>× {li.quantity}</span>
              <span>Rs. {((li.unitPriceCents * li.quantity) / 100).toLocaleString()}</span>
              {li.pendingSync ? <span className="pending-chip">pending sync</span> : null}
            </li>
          ))}
        </ul>
      )}

      <div className="cart-drawer__totals">
        <div>
          <span>Subtotal</span>
          <span>Rs. {(cart.totals.subtotalCents / 100).toLocaleString()}</span>
        </div>
        <div>
          <span>{cart.totals.appliedTax.label}</span>
          <span>Rs. {(cart.totals.taxCents / 100).toLocaleString()}</span>
        </div>
        <div className="cart-drawer__totals-grand">
          <span>Total</span>
          <span>Rs. {(cart.totals.totalCents / 100).toLocaleString()}</span>
        </div>
      </div>

      {blocked ? (
        <p className="checkout-blocked-note">
          Checkout is blocked — {cart.pendingActionCount || "some"} item(s) queued offline
          {machineState === "syncing" ? " (syncing now…)" : " (waiting to reconnect)"}. This
          isn't a disabled button — the state machine itself won't allow the transition into
          checkout until sync completes.
        </p>
      ) : null}

      {machineState === "checkoutComplete" ? (
        <p className="checkout-success-note">Order placed. Thanks!</p>
      ) : (
        <button
          className="cart-drawer__checkout-btn"
          disabled={!canCheckoutNow}
          onClick={() => {
            startCheckout();
            // Demo-only: immediately resolve "checkingOut" -> "checkoutComplete".
            // A real backend call would sit between these two lines.
            window.setTimeout(completeCheckout, 500);
          }}
        >
          {machineState === "checkingOut" ? "Placing order…" : "Checkout"}
        </button>
      )}
    </aside>
  );
}
