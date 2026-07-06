import { describe, it, expect } from "vitest";
import { mergeLineItems, capToAvailableStock } from "./mergeStrategy";
import type { CartLineItem } from "../types/cart";

/**
 * Demonstrates the scenario required by the assignment: a user adds
 * items offline on Device A (phone) and offline on Device B (laptop),
 * then both reconnect and sync.
 */
describe("multi-device offline merge", () => {
  it("unions distinct items and sums quantities on the same product+variant", () => {
    const deviceA: CartLineItem[] = [
      {
        productId: "p-001",
        variantId: "p-001-9-black",
        name: "Ridgeline Runner",
        unitPriceCents: 1249900,
        quantity: 1,
        pendingSync: true,
        addedAt: 1000,
        deviceId: "phone-A"
      },
      {
        productId: "p-002",
        variantId: "p-002-8-white",
        name: "Court Classic",
        unitPriceCents: 999900,
        quantity: 1,
        pendingSync: true,
        addedAt: 1200,
        deviceId: "phone-A"
      }
    ];

    const deviceB: CartLineItem[] = [
      // same product+variant as deviceA's first line -> quantities should sum
      {
        productId: "p-001",
        variantId: "p-001-9-black",
        name: "Ridgeline Runner",
        unitPriceCents: 1249900,
        quantity: 2,
        pendingSync: true,
        addedAt: 1500,
        deviceId: "laptop-B"
      },
      // distinct item only added on device B
      {
        productId: "p-003",
        variantId: "p-003-10-green",
        name: "Trail Ascent",
        unitPriceCents: 1549900,
        quantity: 1,
        pendingSync: true,
        addedAt: 900,
        deviceId: "laptop-B"
      }
    ];

    const merged = mergeLineItems(deviceA, deviceB);

    // 3 distinct product+variant pairs total, none dropped
    expect(merged).toHaveLength(3);

    const ridgeline = merged.find((li) => li.variantId === "p-001-9-black");
    expect(ridgeline?.quantity).toBe(3); // 1 (phone) + 2 (laptop) summed
    expect(ridgeline?.addedAt).toBe(1000); // earliest addedAt preserved

    const trailAscent = merged.find((li) => li.variantId === "p-003-10-green");
    expect(trailAscent?.quantity).toBe(1);

    // Result is ordered by addedAt ascending regardless of source device
    expect(merged.map((li) => li.variantId)).toEqual([
      "p-003-10-green", // addedAt 900
      "p-001-9-black", // addedAt 1000 (min of 1000/1500)
      "p-002-8-white" // addedAt 1200
    ]);
  });

  it("never drops an item even when devices have fully disjoint carts", () => {
    const deviceA: CartLineItem[] = [
      {
        productId: "p-001",
        variantId: "p-001-9-black",
        name: "Ridgeline Runner",
        unitPriceCents: 1249900,
        quantity: 1,
        pendingSync: true,
        addedAt: 100,
        deviceId: "phone-A"
      }
    ];
    const deviceB: CartLineItem[] = [
      {
        productId: "p-002",
        variantId: "p-002-9-white",
        name: "Court Classic",
        unitPriceCents: 999900,
        quantity: 1,
        pendingSync: true,
        addedAt: 50,
        deviceId: "laptop-B"
      }
    ];

    const merged = mergeLineItems(deviceA, deviceB);
    expect(merged).toHaveLength(2);
  });

  it("caps merged quantities to available stock after merge", () => {
    const merged: CartLineItem[] = [
      {
        productId: "p-001",
        variantId: "p-001-10-black",
        name: "Ridgeline Runner",
        unitPriceCents: 1249900,
        quantity: 5,
        pendingSync: true,
        addedAt: 1,
        deviceId: "phone-A"
      }
    ];

    const capped = capToAvailableStock(merged, { "p-001-10-black": 4 });
    expect(capped[0]?.quantity).toBe(4);
  });
});
