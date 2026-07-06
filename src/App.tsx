import React from "react";
import { CartProvider } from "./context/CartContext";
import ProductCard from "./components/ProductCard";
import CartDrawer from "./components/CartDrawer";
import { PRODUCTS } from "./data/products";

export default function App(): React.ReactElement {
  return (
    <CartProvider>
      <div className="app-shell">
        <header className="app-header">
          <span className="app-header__mark">KHIZEX</span>
          <span className="app-header__tagline">Offline-first shoe store — frontend demo</span>
        </header>

        <main className="app-main">
          <section className="product-grid">
            {PRODUCTS.map((product) => (
              <ProductCard key={product.productId} product={product} />
            ))}
          </section>
          <CartDrawer />
        </main>
      </div>
    </CartProvider>
  );
}
