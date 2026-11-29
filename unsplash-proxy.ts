import { createServer } from "node:http";
import { unsplashMiddleware } from "./unsplash-server.ts";

if (!process.env.UNSPLASH_ACCESS_KEY) throw new Error("Set UNSPLASH_ACCESS_KEY before starting the stock photo API.");
const handler = unsplashMiddleware(process.env.UNSPLASH_ACCESS_KEY);
createServer((request, response) => {
  void handler(request, response, () => {
    response.writeHead(404).end();
  });
}).listen(Number(process.env.UNSPLASH_PROXY_PORT ?? 5180), process.env.UNSPLASH_PROXY_HOST ?? "127.0.0.1");
