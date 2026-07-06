/**
 * Shapes for actions that the Service Worker queues in IndexedDB when a
 * network request fails while offline. Kept intentionally small and
 * serializable — these cross the SW <-> IndexedDB <-> main-thread boundary
 * as plain JSON, so no class instances or functions.
 */

export interface AddToCartActionPayload {
  productId: string;
  variantId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
}

export type QueuedAction = {
  /** Primary key in the 'queue' IndexedDB object store */
  queueId: string;
  kind: "ADD_TO_CART";
  payload: AddToCartActionPayload;
  deviceId: string;
  queuedAt: number;
  /** Original request info, kept so the SW can retry the real network call */
  request: {
    url: string;
    method: string;
    bodyJson: string;
  };
  syncStatus: "pending" | "syncing" | "synced" | "failed";
};

/** Messages the SW sends to all controlled clients (main-thread tabs) */
export type ServiceWorkerToClientMessage =
  | { type: "SW_QUEUE_ADDED"; action: QueuedAction }
  | { type: "SW_QUEUE_FLUSH_STARTED"; count: number }
  | { type: "SW_QUEUE_ITEM_SYNCED"; queueId: string; action: QueuedAction }
  | { type: "SW_QUEUE_ITEM_FAILED"; queueId: string; error: string }
  | { type: "SW_QUEUE_FLUSH_COMPLETE"; remaining: number };

/** Messages the main thread sends to the SW */
export type ClientToServiceWorkerMessage =
  | { type: "FLUSH_QUEUE" }
  | { type: "REGISTER_DEVICE"; deviceId: string };
