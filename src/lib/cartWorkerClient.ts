import type { CartWorkerRequest, CartWorkerResponse } from "../types/workerMessages";
import type { CartState } from "../types/cart";

/**
 * Wraps the raw postMessage/onmessage protocol with the cart Web Worker
 * in typed, promise-based calls, so component code never touches
 * `worker.postMessage` directly and never blocks the main thread waiting
 * synchronously — every call here is `await`-able but genuinely async.
 */
export class CartWorkerClient {
  private worker: Worker;
  private pending = new Map<string, (response: CartWorkerResponse) => void>();
  private requestCounter = 0;
  public onStateUpdate: ((cart: CartState) => void) | null = null;

  constructor() {
    this.worker = new Worker(new URL("../workers/cart.worker.ts", import.meta.url), {
      type: "module"
    });
    this.worker.addEventListener("message", (event: MessageEvent<CartWorkerResponse>) => {
      const response = event.data;
      if (response.type === "STATE_UPDATED" && this.onStateUpdate) {
        this.onStateUpdate(response.cart);
      }
      const resolver = this.pending.get(response.requestId);
      if (resolver) {
        resolver(response);
        this.pending.delete(response.requestId);
      }
    });
  }

  private nextRequestId(): string {
    this.requestCounter += 1;
    return `req-${Date.now()}-${this.requestCounter}`;
  }

  private send(request: CartWorkerRequest): Promise<CartWorkerResponse> {
    return new Promise((resolve) => {
      this.pending.set(request.requestId, resolve);
      this.worker.postMessage(request);
    });
  }

  init(deviceId: string): Promise<CartWorkerResponse> {
    return this.send({ type: "INIT", requestId: this.nextRequestId(), deviceId });
  }

  addItem(payload: {
    productId: string;
    variantId: string;
    name: string;
    unitPriceCents: number;
    quantity: number;
    deviceId: string;
    isReplay: boolean;
  }): Promise<CartWorkerResponse> {
    return this.send({ type: "ADD_ITEM", requestId: this.nextRequestId(), payload });
  }

  removeItem(productId: string, variantId: string): Promise<CartWorkerResponse> {
    return this.send({
      type: "REMOVE_ITEM",
      requestId: this.nextRequestId(),
      payload: { productId, variantId }
    });
  }

  setQuantity(productId: string, variantId: string, quantity: number): Promise<CartWorkerResponse> {
    return this.send({
      type: "SET_QUANTITY",
      requestId: this.nextRequestId(),
      payload: { productId, variantId, quantity }
    });
  }

  applyMergedState(lineItems: CartState["lineItems"]): Promise<CartWorkerResponse> {
    return this.send({
      type: "APPLY_MERGED_STATE",
      requestId: this.nextRequestId(),
      payload: { lineItems }
    });
  }

  markSynced(productId: string, variantId: string): Promise<CartWorkerResponse> {
    return this.send({
      type: "MARK_SYNCED",
      requestId: this.nextRequestId(),
      payload: { productId, variantId }
    });
  }

  setPendingCount(count: number): Promise<CartWorkerResponse> {
    return this.send({
      type: "SET_PENDING_COUNT",
      requestId: this.nextRequestId(),
      payload: { count }
    });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
