/// <reference lib="webworker" />
/**
 * Hand-written Service Worker.
 *
 * Deliberately NOT using Workbox or any next-pwa-style wrapper — every
 * line of fetch interception, queueing, and retry logic below is ours.
 * This file is authored in strict TypeScript and compiled by esbuild
 * (see package.json "build:sw") into public/sw.js, which the browser
 * registers as a plain script at the root scope.
 *
 * Responsibility boundary: this file owns detecting a failed "Add to
 * Cart" network call while offline, queueing it in IndexedDB so the UX
 * is "it silently succeeded", and flushing that queue back out once
 * connectivity returns (via the `online`-triggered message from a page,
 * and via the Background Sync API when the browser supports it).
 */
import type { QueuedAction, ClientToServiceWorkerMessage, ServiceWorkerToClientMessage } from "../types/queue";
import { idbPut, idbGetAll, idbDelete, STORE_QUEUE } from "../lib/indexedDb";

declare const self: ServiceWorkerGlobalScope;

const ADD_TO_CART_PATH = "/api/cart/add";
const SYNC_TAG = "khizex-flush-queue";

self.addEventListener("install", () => {
  // Activate this SW as soon as it's finished installing, don't wait for
  // old tabs to close — offline-queueing behavior should apply immediately.
  void self.skipWaiting();
});

self.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event: FetchEvent) => {
  const url = new URL(event.request.url);

  if (event.request.method === "POST" && url.pathname === ADD_TO_CART_PATH) {
    event.respondWith(handleAddToCartFetch(event.request));
  }
  // All other requests fall through to default browser network handling —
  // this assignment's queueing behavior is scoped to the Add-to-Cart action.
});

async function handleAddToCartFetch(request: Request): Promise<Response> {
  const clonedForQueue = request.clone();

  try {
    const response = await fetch(request);
    if (!response.ok) {
      throw new Error(`Server responded ${response.status}`);
    }
    return response;
  } catch (err) {
    // Network failure (offline) OR server error — either way, the user
    // should see success locally and the action gets queued for retry.
    const bodyJson = await clonedForQueue.text();
    const payload = JSON.parse(bodyJson) as QueuedAction["payload"] & { deviceId: string };

    const queuedAction: QueuedAction = {
      queueId: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: "ADD_TO_CART",
      payload: {
        productId: payload.productId,
        variantId: payload.variantId,
        name: payload.name,
        unitPriceCents: payload.unitPriceCents,
        quantity: payload.quantity
      },
      deviceId: payload.deviceId,
      queuedAt: Date.now(),
      request: {
        url: request.url,
        method: request.method,
        bodyJson
      },
      syncStatus: "pending"
    };

    await idbPut(STORE_QUEUE, queuedAction);
    await broadcastToClients({ type: "SW_QUEUE_ADDED", action: queuedAction });
    await tryRegisterBackgroundSync();

    // Synthesize a success response — the calling code (fetch wrapper on
    // the main thread) sees this as if the network call worked.
    return new Response(
      JSON.stringify({ queued: true, queueId: queuedAction.queueId }),
      { status: 202, headers: { "Content-Type": "application/json" } }
    );
  }
}

async function tryRegisterBackgroundSync(): Promise<void> {
  // Background Sync isn't supported everywhere (notably Safari/iOS), so
  // this is a progressive enhancement layered on top of the `online`
  // event flush that the main thread already triggers via postMessage.
  const reg = self.registration as ServiceWorkerRegistration & {
    sync?: { register: (tag: string) => Promise<void> };
  };
  if (reg.sync) {
    try {
      await reg.sync.register(SYNC_TAG);
    } catch {
      // Ignore — the online-event flush path still covers us.
    }
  }
}

self.addEventListener("sync", (event: Event) => {
  const syncEvent = event as Event & { tag: string; waitUntil: (p: Promise<unknown>) => void };
  if (syncEvent.tag === SYNC_TAG) {
    syncEvent.waitUntil(flushQueue());
  }
});

self.addEventListener("message", (event: ExtendableMessageEvent) => {
  const msg = event.data as ClientToServiceWorkerMessage;
  if (msg.type === "FLUSH_QUEUE") {
    event.waitUntil(flushQueue());
  }
});

async function flushQueue(): Promise<void> {
  const items = await idbGetAll<QueuedAction>(STORE_QUEUE);
  const pending = items.filter((item) => item.syncStatus === "pending" || item.syncStatus === "failed");

  if (pending.length === 0) return;

  await broadcastToClients({ type: "SW_QUEUE_FLUSH_STARTED", count: pending.length });

  // Timestamp order matters for multi-device replay correctness — see
  // src/lib/mergeStrategy.ts for why ordering is part of the contract.
  const ordered = [...pending].sort((a, b) => a.queuedAt - b.queuedAt);

  for (const action of ordered) {
    try {
      const response = await fetch(action.request.url, {
        method: action.request.method,
        headers: { "Content-Type": "application/json" },
        body: action.request.bodyJson
      });
      if (!response.ok) throw new Error(`Server responded ${response.status}`);

      await idbDelete(STORE_QUEUE, action.queueId);
      await broadcastToClients({ type: "SW_QUEUE_ITEM_SYNCED", queueId: action.queueId, action });
    } catch (err) {
      await idbPut(STORE_QUEUE, { ...action, syncStatus: "failed" as const });
      await broadcastToClients({
        type: "SW_QUEUE_ITEM_FAILED",
        queueId: action.queueId,
        error: err instanceof Error ? err.message : "Unknown sync error"
      });
    }
  }

  const remaining = await idbGetAll<QueuedAction>(STORE_QUEUE);
  await broadcastToClients({
    type: "SW_QUEUE_FLUSH_COMPLETE",
    remaining: remaining.filter((r) => r.syncStatus !== "synced").length
  });
}

async function broadcastToClients(message: ServiceWorkerToClientMessage): Promise<void> {
  const clientList = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of clientList) {
    client.postMessage(message);
  }
}
