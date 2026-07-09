# KHIZEX — Offline-First Shoe Store Frontend

A frontend-only shoe store built around one idea: the network is going to
misbehave, and the UI should keep working anyway. 3D product viewing is
the visual centerpiece; offline-first architecture is the actual point.

## Stack

- React 18 + strict TypeScript, built with Vite
- **3D:** Three.js via `@react-three/fiber` + `@react-three/drei`
- **Concurrency:** a native dedicated Web Worker (no job-queue library)
- **Offline networking:** a hand-written Service Worker (no Workbox)
- **Persistence:** raw IndexedDB via a ~90-line hand-rolled wrapper
- **State/flow control:** a hand-rolled finite state machine (no XState)

## Running it

```bash
npm install
npm run dev      # builds the SW with esbuild, then starts Vite
```

Open the printed localhost URL. There's a tiny dev-only mock `/api/cart/add`
endpoint (see `vite.config.ts`) standing in for a real backend — this is a
frontend-only assignment, so swap that path for a real API and nothing
else in the app needs to change.

```bash
npm run test      # vitest: FSM + multi-device merge tests
npm run build     # typecheck + SW build + production bundle
```

## Testing the offline scenario by hand

1. `npm run dev`, open the app, open DevTools → Network → set to **Offline**.
2. Click "Add to cart" on a product. It succeeds locally immediately —
   no error toast. The cart badge shows "pending sync" on that line.
3. Try "Checkout" — the button is disabled and a note explains the state
   machine itself refuses to transition into checkout, not just a
   disabled-attribute-for-show.
4. Switch DevTools back to **Online**. The queued action flushes
   automatically (via the `online` event → SW `FLUSH_QUEUE` message, and
   via Background Sync where supported) and the pending flag clears.

## Architecture

```
 ProductCard ──addToCart()──▶ CartContext ──postMessage──▶ cart.worker.ts
      │                            │                            │
      │                     fetch("/api/cart/add")       owns ALL cart
      │                            │                       math + IDB
      ▼                            ▼                        persistence
 ShoeViewer3D              intercepted by sw.js
 (lazy R3F canvas)        (hand-written Service Worker)
                                    │
                          online: passes through
                          offline/5xx: queues in
                          IndexedDB, returns 202,
                          flushes on reconnect
```

### 1. 3D shoe viewer (`src/components/ShoeViewer3D.tsx` + `Scene3D.tsx`)

- `Scene3D.tsx` (the actual `@react-three/fiber` Canvas + `useGLTF` loader)
  is loaded via `React.lazy`, **not** imported eagerly. The production
  build confirms this: `Scene3D` ships as its own ~950KB chunk, completely
  separate from the ~155KB main bundle, so it never blocks initial paint
  or LCP.
- An `IntersectionObserver` in `ShoeViewer3D` does two things: it delays
  mounting `<Scene3D>` at all until a card first scrolls into view (so
  scrolling past products never even fetches the 3D bundle), and once
  mounted it flips `frameloop` between `"always"` and `"never"` so the
  render loop is fully paused the instant the canvas leaves the viewport
  — no battery drain from off-screen WebGL contexts.
- WebGL support is feature-detected up front; unsupported devices (and
  any runtime error inside the 3D tree, caught by a small error boundary)
  fall back to a static `<img>` per product, never a blank canvas.
- Real assets: drop Draco-compressed `.glb` files in `public/models/` and
  set `usePlaceholder={false}`. This scaffold ships with a procedural
  placeholder mesh instead of licensed shoe models, but the real
  `useGLTF` loading path is fully wired and typed.

### 2. Web Worker cart/pricing logic (`src/workers/cart.worker.ts`)

All cart mutation and price/tax/total math happens **inside the worker**,
never in component state. The main thread only ever sends one of the
typed requests below and receives a `STATE_UPDATED`/`ERROR` response —
see `src/types/workerMessages.ts` for the full discriminated union.

| Request (`main → worker`) | Purpose |
|---|---|
| `INIT` | Load persisted cart from IndexedDB on boot |
| `ADD_ITEM` | Add/increment a line item; recompute totals |
| `REMOVE_ITEM` | Drop a line item entirely |
| `SET_QUANTITY` | Set an explicit quantity (0 removes the line) |
| `APPLY_MERGED_STATE` | Replace line items with a multi-device merge result |
| `MARK_SYNCED` | Clear `pendingSync` once the server ack's a queued add |
| `SET_PENDING_COUNT` | Track how many offline actions are still queued |

The worker persists to IndexedDB itself after every mutation (IndexedDB
is available inside dedicated workers), so "mutate → recalc → persist"
is one atomic-feeling step with zero main-thread involvement.
`src/lib/cartWorkerClient.ts` wraps the raw `postMessage` calls in typed
promises so component code just does `await client.addItem(...)`.

### 3. Hand-written Service Worker (`src/sw/service-worker.ts`)

Authored in strict TypeScript, compiled by esbuild into `public/sw.js`
(`npm run build:sw`) — no Workbox, no `next-pwa`, no black box. It:

- Intercepts `fetch` events for `POST /api/cart/add` only.
- On success, passes the response straight through.
- On failure (offline, or a non-2xx from the server), it **queues** the
  original request body into IndexedDB's `queue` store and responds with
  a synthetic `202 { queued: true }` instead of letting the network error
  surface — from the caller's point of view, the add "just worked."
- Flushes the queue two ways: the main thread posts `FLUSH_QUEUE` the
  instant `window`'s `online` event fires, and the SW also registers a
  Background Sync tag as a progressive enhancement for browsers that
  support firing sync in the background even before a tab reopens.
- Broadcasts typed progress messages (`SW_QUEUE_ADDED`,
  `SW_QUEUE_FLUSH_STARTED`, `SW_QUEUE_ITEM_SYNCED`,
  `SW_QUEUE_ITEM_FAILED`, `SW_QUEUE_FLUSH_COMPLETE`) to every open tab so
  the UI and state machine can react — see `src/types/queue.ts`.

### 4. IndexedDB, not LocalStorage (`src/lib/indexedDb.ts`)

- LocalStorage's API is fully synchronous — every read/write blocks
  whatever thread calls it. For a Service Worker it's moot anyway:
  **LocalStorage isn't available inside a Service Worker at all.**
- LocalStorage only stores strings, so structured objects (line items,
  queued request payloads) need manual `JSON.stringify`/`parse` with no
  schema, no indexes, and a hard ~5MB ceiling.
- IndexedDB is asynchronous, stores structured-clone-able objects
  natively, supports indexes (used here for `by-status` and `by-queuedAt`
  on the queue store), and is available in every context this app needs:
  the window, the dedicated cart worker, and the Service Worker.
- The one deliberate exception: a single opaque `deviceId` string lives
  in LocalStorage (`CartContext.tsx`), because it's a single scalar
  value, not structured data, and reading it synchronously on boot is
  fine — this isn't "LocalStorage in disguise" for the cart/queue data
  the assignment is actually about.
- Both cart state and the offline queue survive a full page reload or
  the browser closing and reopening, since they live in IndexedDB, not
  in memory.

### 5. Finite state machine (`src/lib/cartMachine.ts`)

```
                    ADD_ONLINE
      ┌──────────────────────────────────┐
      │                                   ▼
   ┌──────┐  ADD_OFFLINE   ┌────────────────────┐  RECONNECT   ┌─────────┐
   │ idle │ ─────────────▶ │ itemQueuedOffline  │ ────────────▶│ syncing │
   └──────┘                └────────────────────┘               └─────────┘
      │ START_CHECKOUT              │ START_CHECKOUT                 │
      ▼                             ▼                        SYNC_COMPLETE│SYNC_FAILED
 ┌────────────────┐         ┌────────────────┐                        │      │
 │ checkoutBlocked │◀───────┤ checkoutBlocked│◀───────────────────────┘      │
 └────────────────┘         └────────────────┘                               ▼
                                                                    itemQueuedOffline

   readyToCheckout ──START_CHECKOUT──▶ checkingOut ──CHECKOUT_SUCCESS──▶ checkoutComplete
                                             │
                                        CHECKOUT_FAIL
                                             ▼
                                      readyToCheckout
```

The transition table in `cartMachine.ts` is the single source of truth.
Critically, **`readyToCheckout` is the only state with a `START_CHECKOUT`
edge that leads to `checkingOut`.** Every other state's `START_CHECKOUT`
edge leads to `checkoutBlocked` (or is simply absent, which is a no-op).
`canCheckout(state)` is a one-line predicate checked by the UI — but even
if a component ignored that predicate and called `send(state,
{type:"START_CHECKOUT"})` directly while offline, the table itself
returns `checkoutBlocked`, not `checkingOut`. There's no code path that
produces a checkout attempt while an offline add is pending; it isn't
enforced by hiding or disabling a button. Unit tests for this live in
`src/lib/cartMachine.test.ts`.

### 6. Multi-device merge strategy (`src/lib/mergeStrategy.ts`)

**Chosen strategy: timestamp-ordered union-merge with quantity
summation, keyed by `productId + variantId`.**

- **Union:** every distinct `(productId, variantId)` pair queued on
  either device survives the merge — nothing is silently dropped.
- **Dedup key** is `(productId, variantId)`, not `productId` alone,
  since size 10/black and size 9/white are different purchases.
- **Conflict resolution:** when the *same* `(productId, variantId)` was
  queued on both devices, quantities are **summed**, not last-write-wins.
- **Ordering:** the merged result is sorted by ascending `addedAt`, so
  the synced cart's item order matches what a single-device session
  would have produced.

**Why summation instead of last-write-wins:** adding to cart is an
additive intent ("one more pair"), not a settings field with one current
value. If 1 pair is added on a phone and 1 more on a laptop while both
are offline, the user wants 2 pairs once they sync — not whichever
device happened to reconnect last. Last-write-wins is the right call for
a field like a shipping address edit; it's wrong here, and would look
like a bug ("I added 2, cart shows 1") rather than a deliberate policy.

**Why not a raw timestamp-replay with no dedup step:** replaying every
`ADD_ITEM` event against the server in timestamp order also works and is
simpler, and is effectively what happens under the hood once the merge
is computed. But without first deduplicating client-side, the *server*
would need to implement the same conflict math, doubling the surface
area for bugs. Merging client-side first keeps `cart.worker.ts`'s
reducer simple: it only ever needs to know how to add or overwrite a
single line, never how to arbitrate between two devices.

Demonstrated in `src/lib/mergeStrategy.test.ts`: two devices each queue
overlapping and disjoint items offline; the test asserts the merged
result unions all distinct lines, sums the overlapping quantity, and
preserves ascending `addedAt` order. A follow-on `capToAvailableStock`
helper clamps merged quantities against current stock as a separate,
later concern from conflict resolution itself.

### 7. Strict TypeScript

`tsconfig.json` enables `strict`, `noImplicitAny`, `noUnusedLocals`, and
`noUnusedParameters`. The Service Worker is checked separately against
`tsconfig.sw.json` (its own global scope — `WebWorker` lib, no DOM) since
`sw.js` is compiled independently via esbuild rather than bundled into
the main Vite graph. Every cart/queue/worker message shape has an
explicit interface or discriminated union in `src/types/`; there is no
`any` anywhere in the codebase.

## Project layout

```
src/
  types/            product, cart, worker-message, and queue types
  lib/
    indexedDb.ts     hand-rolled IndexedDB promise wrapper
    cartMachine.ts   hand-rolled finite state machine
    cartWorkerClient.ts  typed main-thread <-> worker bridge
    mergeStrategy.ts multi-device merge + tests
    swRegistration.ts SW registration + online-event flush trigger
  workers/
    cart.worker.ts   owns all cart mutation/pricing/persistence
  sw/
    service-worker.ts  hand-written offline-queue Service Worker
  components/
    ShoeViewer3D.tsx  lazy-load + IntersectionObserver + fallback wrapper
    Scene3D.tsx        the actual R3F canvas (code-split)
    ProductCard.tsx, CartDrawer.tsx
  context/
    CartContext.tsx    wires FSM + worker client + SW messages together
  data/products.ts   mock catalog (swap for a real API)
```

## What's mocked / left as an integration point

- `/api/cart/add` is answered by a tiny dev-only Vite middleware
  (`vite.config.ts`), since this is a frontend-only assignment with no
  real backend. Point it at a real endpoint and nothing else changes.
- No licensed `.glb` shoe models ship in this repo; `Scene3D.tsx` renders
  a procedural placeholder mesh by default. The real Draco/`useGLTF`
  loading path is implemented and used the moment `usePlaceholder={false}`
  is set with a real model file in `public/models/`.

## 3D Model Credits

- Ridgeline Runner: "MaterialsVariantsShoe" by Khronos Group (CC BY 4.0)
- Court Classic: "Sneakers" by Poly by Google (CC BY 3.0), via poly.pizza
- Trail Ascent: "Boots" by Isa Lousberg (CC0), via poly.pizza