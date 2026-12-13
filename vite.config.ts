import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { unsplashMiddleware } from "./unsplash-server.ts";
import { reviewMiddleware } from "./review-server.ts";
import { resolve } from "node:path";

function stockPhotos(accessKey?: string): Plugin {
  const middleware = unsplashMiddleware(accessKey);
  return {
    name: "cardcraft-stock-photos",
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

function reviewSharing(key?: string, directory?: string): Plugin {
  const middleware = reviewMiddleware(key, directory);
  return {
    name: "cardcraft-reviews",
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

export default defineConfig(({ mode }) => {
  const reviewEnvironment = loadEnv(mode, process.cwd(), "CARDCRAFT_REVIEW_");
  const reviewDirectory = resolve(reviewEnvironment.CARDCRAFT_REVIEW_DIR || ".cardcraft-reviews").replaceAll("\\", "/");
  return {
  ...(mode === "e2e" ? {
    cacheDir: "node_modules/.vite-e2e",
    optimizeDeps: { entries: ["index.html", "src/**/*.{ts,tsx}", "!src/tests/**"] },
  } : {}),
  server: {
    ...(mode === "e2e" ? { hmr: false, watch: null } : {}),
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.cardcraft-reviews/**", `${reviewDirectory}/**`] },
  },
  plugins: [
    stockPhotos(loadEnv(mode, process.cwd(), "UNSPLASH_").UNSPLASH_ACCESS_KEY),
    reviewSharing(reviewEnvironment.CARDCRAFT_REVIEW_PUBLISH_KEY, reviewDirectory),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg"],
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
      },
      manifest: {
        name: "CardCraft",
        short_name: "CardCraft",
        description: "Private browser studio for Instagram quote cards, carousels, and X posts.",
        theme_color: "#09090b",
        background_color: "#09090b",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "page-fold.png",
            sizes: "1254x1254",
            type: "image/png",
            purpose: "any",
          },
        ],
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts", "unsplash-server.test.ts", "review-server.test.ts"],
  },
  };
});
