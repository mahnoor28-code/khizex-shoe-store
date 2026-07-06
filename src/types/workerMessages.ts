import type { CartState } from "./cart";

/**
 * Main thread -> Cart Worker
 *
 * The worker owns ALL cart mutation and price/tax/total math. The main
 * thread never mutates cart state directly; it only ever dispatches one
 * of these typed requests and waits for a WorkerResponse.
 */
export type CartWorkerRequest =
  | {
      type: "INIT";
      requestId: string;
      deviceId: string;
    }
  | {
      type: "ADD_ITEM";
      requestId: string;
      payload: {
        productId: string;
        variantId: string;
        name: string;
        unitPriceCents: number;
        quantity: number;
        deviceId: string;
        /** true when this add is being replayed from the offline queue on sync */
        isReplay: boolean;
      };
    }
  | {
      type: "REMOVE_ITEM";
      requestId: string;
      payload: { productId: string; variantId: string };
    }
  | {
      type: "SET_QUANTITY";
      requestId: string;
      payload: { productId: string; variantId: string; quantity: number };
    }
  | {
      type: "APPLY_MERGED_STATE";
      requestId: string;
      payload: { lineItems: CartState["lineItems"] };
    }
  | {
      type: "MARK_SYNCED";
      requestId: string;
      payload: { productId: string; variantId: string };
    }
  | {
      type: "SET_PENDING_COUNT";
      requestId: string;
      payload: { count: number };
    };

/**
 * Cart Worker -> Main thread
 */
export type CartWorkerResponse =
  | {
      type: "STATE_UPDATED";
      requestId: string;
      cart: CartState;
    }
  | {
      type: "ERROR";
      requestId: string;
      message: string;
    };

export type CartWorkerRequestType = CartWorkerRequest["type"];
export type CartWorkerResponseType = CartWorkerResponse["type"];
