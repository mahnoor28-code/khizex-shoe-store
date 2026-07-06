import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { CartState } from "../types/cart";
import { emptyCartState } from "../types/cart";
import type { CartMachineState } from "../lib/cartMachine";
import { send as sendMachineEvent, canCheckout } from "../lib/cartMachine";
import { CartWorkerClient } from "../lib/cartWorkerClient";
import { registerServiceWorker, postToServiceWorker } from "../lib/swRegistration";
import type { ServiceWorkerToClientMessage } from "../types/queue";
import type { Product, ProductVariant } from "../types/product";

function getOrCreateDeviceId(): string {
  const key = "khizex-device-id";
  const existing = localStorage.getItem(key);
  // NOTE: LocalStorage here is intentional and fine — it stores a single
  // opaque string identifier, not structured cart/queue data. It's the
  // one place in the app LocalStorage is appropriate (see README).
  if (existing) return existing;
  const fresh = `device-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(key, fresh);
  return fresh;
}

interface CartContextValue {
  cart: CartState;
  machineState: CartMachineState;
  isOnline: boolean;
  canCheckoutNow: boolean;
  deviceId: string;
  addToCart: (product: Product, variant: ProductVariant, quantity: number) => Promise<void>;
  startCheckout: () => void;
  completeCheckout: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [cart, setCart] = useState<CartState>(() =>
    emptyCartState({ rate: 0.17, label: "Sales Tax" })
  );
  const [machineState, setMachineState] = useState<CartMachineState>("idle");
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const clientRef = useRef<CartWorkerClient | null>(null);
  const deviceIdRef = useRef<string>(getOrCreateDeviceId());

  useEffect(() => {
    const client = new CartWorkerClient();
    clientRef.current = client;
    client.onStateUpdate = (nextCart) => setCart(nextCart);
    void client.init(deviceIdRef.current);

    void registerServiceWorker((message: ServiceWorkerToClientMessage) => {
      switch (message.type) {
        case "SW_QUEUE_ADDED":
          setMachineState((s) => sendMachineEvent(s, { type: "ADD_OFFLINE" }));
          break;
        case "SW_QUEUE_FLUSH_STARTED":
          setMachineState((s) => sendMachineEvent(s, { type: "RECONNECT" }));
          break;
        case "SW_QUEUE_ITEM_SYNCED": {
          const { productId, variantId } = message.action.payload;
          void clientRef.current?.markSynced(productId, variantId);
          break;
        }
        case "SW_QUEUE_FLUSH_COMPLETE":
          setMachineState((s) =>
            sendMachineEvent(s, { type: "SYNC_COMPLETE", remaining: message.remaining })
          );
          void clientRef.current?.setPendingCount(message.remaining);
          break;
        case "SW_QUEUE_ITEM_FAILED":
          setMachineState((s) => sendMachineEvent(s, { type: "SYNC_FAILED" }));
          break;
        default: {
          const _exhaustive: never = message;
          void _exhaustive;
        }
      }
    });

    const handleOnline = (): void => setIsOnline(true);
    const handleOffline = (): void => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      client.terminate();
    };
  }, []);

  const addToCart = useCallback(
    async (product: Product, variant: ProductVariant, quantity: number): Promise<void> => {
      const deviceId = deviceIdRef.current;

      // Optimistic local update via the worker regardless of connectivity —
      // the user always sees the item appear immediately.
      await clientRef.current?.addItem({
        productId: product.productId,
        variantId: variant.variantId,
        name: product.name,
        unitPriceCents: product.priceCents,
        quantity,
        deviceId,
        isReplay: false
      });

      try {
        const response = await fetch("/api/cart/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: product.productId,
            variantId: variant.variantId,
            name: product.name,
            unitPriceCents: product.priceCents,
            quantity,
            deviceId
          })
        });

        if (response.status === 202) {
          // The Service Worker intercepted a failure and queued this
          // action itself — treat exactly like the offline path.
          setMachineState((s) => sendMachineEvent(s, { type: "ADD_OFFLINE" }));
          return;
        }

        // Succeeded directly (not queued by the SW) — this line item is
        // already synced, so clear the pending flag the worker set
        // optimistically when it was first added.
        await clientRef.current?.markSynced(product.productId, variant.variantId);
        setMachineState((s) => sendMachineEvent(s, { type: "ADD_ONLINE" }));
      } catch {
        // fetch() itself threw — SW wasn't controlling this page yet
        // (e.g. first load) or SW is entirely unsupported. Fall back to
        // the same "queued offline" UX rather than surfacing an error.
        setMachineState((s) => sendMachineEvent(s, { type: "ADD_OFFLINE" }));
      }
    },
    []
  );

  const startCheckout = useCallback((): void => {
    setMachineState((s) => sendMachineEvent(s, { type: "START_CHECKOUT" }));
  }, []);

  const completeCheckout = useCallback((): void => {
    setMachineState((s) => sendMachineEvent(s, { type: "CHECKOUT_SUCCESS" }));
  }, []);

  useEffect(() => {
    if (isOnline) {
      postToServiceWorker({ type: "FLUSH_QUEUE" });
    }
  }, [isOnline]);

  const value: CartContextValue = {
    cart,
    machineState,
    isOnline,
    canCheckoutNow: canCheckout(machineState),
    deviceId: deviceIdRef.current,
    addToCart,
    startCheckout,
    completeCheckout
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}