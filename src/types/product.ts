/**
 * Product catalog types. Every shoe/variant shape used across the app,
 * the cart worker, and the service worker's queued payloads must trace
 * back to these interfaces — no `any`.
 */

export interface ProductVariant {
  variantId: string;
  size: number; // US sizing
  color: string;
  stock: number;
}

export interface Product {
  productId: string;
  name: string;
  brand: string;
  priceCents: number; // always store money as integer cents
  description: string;
  /** Path to a Draco-compressed .glb, served from /public/models */
  modelUrl: string;
  /** Static fallback for no-WebGL / low-end devices */
  fallbackImageUrl: string;
  /** True once a real .glb file exists at modelUrl (see public/models/) */
  hasRealModel?: boolean;
  variants: ProductVariant[];
}

export interface TaxRule {
  /** e.g. 0.17 for 17% */
  rate: number;
  label: string;
}
