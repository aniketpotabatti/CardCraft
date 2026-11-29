import { createServer } from "node:http";
import { unsplashMiddleware } from "./unsplash-server.ts";
import { reviewMiddleware } from "./review-server.ts";

if (!process.env.UNSPLASH_ACCESS_KEY && !process.env.CARDCRAFT_REVIEW_PUBLISH_KEY) throw new Error("Configure at least one CardCraft API.");
const handler = unsplashMiddleware(process.env.UNSPLASH_ACCESS_KEY);
const reviews = reviewMiddleware(process.env.CARDCRAFT_REVIEW_PUBLISH_KEY, process.env.CARDCRAFT_REVIEW_DIR);
createServer((request, response) => {
  void handler(request, response, () => {
    void reviews(request, response, () => response.writeHead(404).end());
  });
}).listen(Number(process.env.UNSPLASH_PROXY_PORT ?? 5180), process.env.UNSPLASH_PROXY_HOST ?? "127.0.0.1");
