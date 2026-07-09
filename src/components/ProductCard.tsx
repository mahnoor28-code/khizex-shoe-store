import React, { useState } from "react";
import type { Product } from "../types/product";
import ShoeViewer3D from "./ShoeViewer3D";
import { useCart } from "../context/CartContext";

export default function ProductCard({ product }: { product: Product }): React.ReactElement {
  const { addToCart, isOnline } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.variantId ?? "");
  const [justAdded, setJustAdded] = useState(false);

  const selectedVariant = product.variants.find((v) => v.variantId === selectedVariantId);

  async function handleAdd(): Promise<void> {
    if (!selectedVariant) return;
    await addToCart(product, selectedVariant, 1);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1600);
  }

  return (
    <article className="product-card">
      <ShoeViewer3D
        modelUrl={product.modelUrl}
        fallbackImageUrl={product.fallbackImageUrl}
        productName={product.name}
        usePlaceholder={!product.hasRealModel}
      />
      <div className="product-card__body">
        <p className="product-card__brand">{product.brand}</p>
        <h3 className="product-card__name">{product.name}</h3>
        <p className="product-card__desc">{product.description}</p>
        <p className="product-card__price">Rs. {(product.priceCents / 100).toLocaleString()}</p>

        <select
          className="product-card__variant-select"
          value={selectedVariantId}
          onChange={(e) => setSelectedVariantId(e.target.value)}
        >
          {product.variants.map((v) => (
            <option key={v.variantId} value={v.variantId} disabled={v.stock === 0}>
              Size {v.size} · {v.color} {v.stock === 0 ? "(out of stock)" : ""}
            </option>
          ))}
        </select>

        <button
          className="product-card__add-btn"
          onClick={() => void handleAdd()}
          disabled={!selectedVariant || selectedVariant.stock === 0}
        >
          {justAdded ? (isOnline ? "Added ✓" : "Queued — will sync ✓") : "Add to cart"}
        </button>
      </div>
    </article>
  );
}
