import type { ClientToServiceWorkerMessage, ServiceWorkerToClientMessage } from "../types/queue";

export async function registerServiceWorker(
  onMessage: (message: ServiceWorkerToClientMessage) => void
): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) {
    // No SW support: the app should still function online, just without
    // offline queueing. Callers treat this as "always online" mode.
    return null;
  }

  const registration = await navigator.serviceWorker.register("/sw.js");

  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    onMessage(event.data as ServiceWorkerToClientMessage);
  });

  // Progressive-enhancement flush trigger: Background Sync doesn't fire
  // reliably on every browser (Safari/iOS lacks it entirely), so we also
  // explicitly ask the SW to flush the instant the browser reports it's
  // back online.
  window.addEventListener("online", () => {
    postToServiceWorker({ type: "FLUSH_QUEUE" });
  });

  return registration;
}

export function postToServiceWorker(message: ClientToServiceWorkerMessage): void {
  navigator.serviceWorker.controller?.postMessage(message);
}
