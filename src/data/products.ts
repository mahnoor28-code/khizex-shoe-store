import type { Product } from "../types/product";

// No licensed .glb assets ship with this scaffold — drop real
// Draco-compressed .glb files into /public/models and flip
// `usePlaceholder={false}` on <ShoeViewer3D> per product page.
export const PRODUCTS: Product[] = [
  {
    productId: "p-001",
    name: "Ridgeline Runner",
    brand: "KHIZEX",
    priceCents: 1249900,
    description: "Lightweight daily trainer with a responsive foam midsole.",
    modelUrl: "/models/ridgeline-runner.glb",
    fallbackImageUrl: "/models/fallback/ridgeline-runner.svg",
    hasRealModel: true,
    variants: [
      { variantId: "p-001-9-black", size: 9, color: "Black", stock: 12 },
      { variantId: "p-001-10-black", size: 10, color: "Black", stock: 4 },
      { variantId: "p-001-9-white", size: 9, color: "White", stock: 0 }
    ]
  },
  {
    productId: "p-002",
    name: "Court Classic",
    brand: "KHIZEX",
    priceCents: 999900,
    description: "Low-top court sneaker, leather upper, gum sole.",
    modelUrl: "/models/court-classic.glb",
    fallbackImageUrl: "/models/fallback/court-classic.svg",
    hasRealModel: true,
    variants: [
      { variantId: "p-002-8-white", size: 8, color: "White", stock: 20 },
      { variantId: "p-002-9-white", size: 9, color: "White", stock: 15 }
    ]
  },
  {
    productId: "p-003",
    name: "Trail Ascent",
    brand: "KHIZEX",
    priceCents: 1549900,
    description: "Rugged trail shoe, waterproof membrane, aggressive lugs.",
    modelUrl: "/models/trail-ascent.glb",
    fallbackImageUrl: "/models/fallback/trail-ascent.svg",
    hasRealModel: true,
    variants: [
      { variantId: "p-003-10-green", size: 10, color: "Moss Green", stock: 7 },
      { variantId: "p-003-11-green", size: 11, color: "Moss Green", stock: 3 }
    ]
  }
];
