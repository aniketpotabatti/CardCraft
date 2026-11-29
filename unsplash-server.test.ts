import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, expect, it, vi } from "vitest";
import { unsplashMiddleware } from "./unsplash-server.ts";

async function run(path: string, method: string, key = "server-only-key") {
  const request = { url: path, method, headers: {} } as IncomingMessage;
  const writeHead = vi.fn();
  const end = vi.fn();
  const response = { writeHead, end } as unknown as ServerResponse;
  await unsplashMiddleware(key)(request, response, vi.fn());
  return { status: writeHead.mock.calls[0][0], body: JSON.parse(end.mock.calls[0][0]) };
}

afterEach(() => vi.unstubAllGlobals());

it("searches Unsplash from the server and returns the original hotlinks without credentials", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ total_pages: 2, results: [{
    id: "abc", alt_description: "Studio", width: 1000, height: 750,
    urls: { small: "https://images.unsplash.com/thumb?ixid=123", regular: "https://images.unsplash.com/photo?ixid=123" },
    links: { html: "https://unsplash.com/photos/abc", download_location: "https://api.unsplash.com/photos/abc/download?ixid=123" },
    user: { name: "Studio Photographer", links: { html: "https://unsplash.com/@studio" } },
  }] }));
  vi.stubGlobal("fetch", fetchMock);
  const result = await run("/api/unsplash/search?q=design%20studio", "GET");
  expect(result.status).toBe(200);
  const [upstream, options] = fetchMock.mock.calls[0];
  expect(upstream.origin + upstream.pathname).toBe("https://api.unsplash.com/search/photos");
  expect(upstream.searchParams.get("query")).toBe("design studio");
  expect(options.headers.Authorization).toBe("Client-ID server-only-key");
  expect(result.body.photos[0].url).toBe("https://images.unsplash.com/photo?ixid=123");
  expect(result.body.hasMore).toBe(true);
  expect(JSON.stringify(result.body)).not.toContain("server-only-key");
});

it("tracks only valid Unsplash download links with their original query parameters", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ url: "https://example.com" }));
  vi.stubGlobal("fetch", fetchMock);
  const base = "/api/unsplash/download?location=";
  expect((await run(base + encodeURIComponent("https://example.com/photos/abc/download"), "POST")).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  const download = "https://api.unsplash.com/photos/abc/download?ixid=123";
  const result = await run(base + encodeURIComponent(download), "POST");
  expect(result).toEqual({ status: 200, body: {} });
  expect(fetchMock.mock.calls[0][0].href).toBe(download);
});

it("uses the full photo record when a search result omits download_location", async () => {
  const download = "https://api.unsplash.com/photos/abc/download?ixid=123";
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ links: { download_location: download } }))
    .mockResolvedValueOnce(Response.json({ url: "https://images.unsplash.com/photo" }));
  vi.stubGlobal("fetch", fetchMock);
  expect((await run("/api/unsplash/download?id=abc", "POST")).status).toBe(200);
  expect(fetchMock.mock.calls.map(([url]) => url.href)).toEqual(["https://api.unsplash.com/photos/abc", download]);
});
