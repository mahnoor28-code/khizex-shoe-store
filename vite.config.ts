import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Tiny mock backend, dev-server only. This assignment is frontend-only —
 * there is no real order/cart API — so this plugin stands in for one just
 * well enough to demonstrate the full offline-queue/sync loop end to end.
 * Swap this for a real API by pointing the same paths at your backend;
 * nothing else in the app needs to change since all cart networking goes
 * through fetch("/api/cart/add") regardless of who answers it.
 */
function mockCartApi(): Plugin {
  return {
    name: "khizex-mock-cart-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method === "POST" && req.url === "/api/cart/add") {
          let body = "";
          req.on("data", (chunk) => (body += chunk));
          req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, echoed: body.length > 0 }));
          });
          return;
        }
        next();
      });
    }
  };
}

// The hand-written Service Worker lives at src/sw/service-worker.ts and is
// compiled separately (see package.json -> "build:sw") into public/sw.js
// with esbuild, NOT bundled by Vite's app graph. This keeps it a genuine
// standalone script the browser installs at the root scope, while still
// letting us author it in strict TypeScript.
export default defineConfig({
  plugins: [react(), mockCartApi()],
  worker: {
    format: "es"
  }
});
