# KHIZEX — Demo Walkthrough

This is a walkthrough of how the offline shopping flow and the multi-device
sync actually behave, based on testing the app locally with `npm run dev`
and using Chrome DevTools to simulate losing and regaining internet
connection. All the screenshots below are from my own local testing, not
mockups.

## 1. The app running normally

Here's the store with the product catalog, the 3D shoe viewers, and the
cart panel on the right showing an "Online" status.

![App running](./demo-screenshots/01-app-running.png)

## 2. Going offline and adding to cart

To test this, I opened Chrome DevTools, went to the Network tab, and set
the throttling dropdown to "Offline" so the browser genuinely can't reach
the internet. Then I clicked "Add to cart" on the Ridgeline Runner.

Instead of showing an error, the app behaved as if the add worked. The
cart banner changed to "Offline — actions are queued locally," and the
item showed up right away with a small "pending sync" tag next to it.
What's actually happening underneath is that the hand-written Service
Worker caught the failed network request and saved it into IndexedDB so
it isn't lost, rather than letting the browser show a connection error.

![Offline add to cart](./demo-screenshots/02-offline-add-to-cart.png)

While this pending item exists, trying to check out doesn't work. That's
not just a disabled button for show — the checkout flow is built as a
state machine, and there's simply no path from "an offline action is
still pending" to "checkout allowed." It has to go through syncing first.

## 3. Reconnecting and watching it sync itself

Next, I switched the DevTools throttling back to "Online / No
throttling" and didn't touch anything else. Within a couple of seconds,
the pending item synced on its own — no button to click, no refresh
needed. The "pending sync" tag disappeared, and the Checkout button went
from disabled to clickable.

![Reconnect and auto-sync](./demo-screenshots/03-reconnect-auto-sync.png)

This happens because the app listens for the browser's "online" event
and tells the Service Worker to flush anything it's holding onto. The
Service Worker then quietly retries the queued request in the
background.

## 4. Checking out

With nothing left pending, checkout goes through normally and the order
confirmation shows up.

![Checkout success](./demo-screenshots/04-checkout-success.png)

## 5. Testing the multi-device scenario

The trickier scenario the assignment asks for is: what happens if
someone adds items offline on their phone, and separately adds items
offline on their laptop, and both devices come back online later? That's
hard to demonstrate by hand since it means running two separate offline
sessions at once, so instead I wrote an automated test for it
(`src/lib/mergeStrategy.test.ts`), which runs alongside the rest of the
test suite with `npm test`.

![Automated tests passing](./demo-screenshots/05-automated-tests-passing.png)

In the test, the phone adds one Ridgeline Runner (size 9, black) and one
Court Classic while offline. Separately, the laptop adds two more of
that exact same Ridgeline Runner, plus a Trail Ascent that only exists
on the laptop's cart. Once merged, all three distinct items are still
there — nothing gets dropped just because it only existed on one device.
The Ridgeline Runner line, which both devices touched, ends up with a
quantity of three, since the two quantities get added together instead
of one device's cart simply overwriting the other's. The merged list is
also ordered by when each item was originally added, so it reads the
same way a normal single-device cart would.

There are two more tests alongside that one — one checks that two
completely different carts (no overlapping items at all) still merge
without losing anything, and another checks that if the merged quantity
ends up higher than what's actually in stock, it gets capped down
correctly.

## Summing it up

Offline add-to-cart works without throwing an error at the user, the
queued action syncs by itself once the connection comes back, checkout
is genuinely blocked while something is still pending rather than just
visually disabled, and the multi-device merge behaves the way it's
supposed to — verified through both manual testing and the automated
test suite.
