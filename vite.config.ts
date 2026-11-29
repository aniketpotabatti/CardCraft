import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { unsplashMiddleware } from "./unsplash-server.ts";

function stockPhotos(accessKey?: string): Plugin {
  const middleware = unsplashMiddleware(accessKey);
  return {
    name: "cardcraft-stock-photos",
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    stockPhotos(loadEnv(mode, process.cwd(), "UNSPLASH_").UNSPLASH_ACCESS_KEY),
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
        short_name: "Card Studio",
        description: "Private browser studio for Instagram quote cards, carousels, and X posts.",
        theme_color: "#09090b",
        background_color: "#09090b",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts", "unsplash-server.test.ts"],
  },
}));
