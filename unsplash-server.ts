import type { IncomingMessage, ServerResponse } from "node:http";

const apiOrigin = "https://api.unsplash.com";

type UpstreamPhoto = {
  id: string;
  alt_description?: string;
  description?: string;
  urls: { small: string; regular: string };
  links: { html: string; download_location?: string };
  width: number;
  height: number;
  user: { name: string; links: { html: string } };
};

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function downloadUrl(location: string | undefined) {
  if (!location) return;
  try {
    const url = new URL(location);
    if (url.origin === apiOrigin && !url.username && !url.password &&
        /^\/photos\/[\w-]{1,96}\/download$/.test(url.pathname)) return url;
  } catch {
    return;
  }
}

export function unsplashMiddleware(accessKey?: string) {
  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    let input: URL;
    try {
      input = new URL(request.url ?? "/", "http://localhost");
    } catch {
      return json(response, 400, { message: "Invalid request URL." });
    }
    const search = input.pathname === "/api/unsplash/search";
    const track = input.pathname === "/api/unsplash/download";
    if (!search && !track) return next();
    if (request.method !== (search ? "GET" : "POST")) return json(response, 405, { message: "Method not allowed." });
    if (request.headers["sec-fetch-site"] === "cross-site") return json(response, 403, { message: "Use the CardCraft stock photo panel." });
    if (!accessKey) return json(response, 503, { message: "Stock photo search hasn’t been configured on this server." });

    let url: URL | undefined;
    let page = 1;
    if (search) {
      const query = input.searchParams.get("q")?.trim();
      page = Number(input.searchParams.get("page") ?? 1);
      if (!query || query.length > 100 || !Number.isInteger(page) || page < 1 || page > 100) {
        return json(response, 400, { message: "Enter a search of 1–100 characters." });
      }
      url = new URL("/search/photos", apiOrigin);
      url.search = new URLSearchParams({ query, page: String(page), per_page: "15", content_filter: "high" }).toString();
    } else {
      const location = input.searchParams.get("location") || undefined;
      url = downloadUrl(location);
      if (location && !url) {
        return json(response, 400, { message: "The photo download reference is invalid." });
      }
    }

    try {
      const signal = AbortSignal.timeout(9000);
      const requestUnsplash = (target: URL) => fetch(target, {
        headers: { Authorization: `Client-ID ${accessKey}`, "Accept-Version": "v1" },
        signal,
        redirect: "error",
      });
      if (!url) {
        const id = input.searchParams.get("id") ?? "";
        if (!/^[\w-]{1,96}$/.test(id)) return json(response, 400, { message: "The photo identifier is invalid." });
        const details = await requestUnsplash(new URL(`/photos/${id}`, apiOrigin));
        if (details.ok) {
          const photo = await details.json() as UpstreamPhoto;
          url = downloadUrl(photo.links.download_location);
        }
        if (!url) return json(response, 502, { message: "Unsplash could not verify this photo. Try another result." });
      }
      const upstream = await requestUnsplash(url);
      if (!upstream.ok) {
        const rateLimited = upstream.status === 429 || upstream.headers.get("X-Ratelimit-Remaining") === "0";
        return json(response, rateLimited ? 429 : 502, { message: rateLimited
          ? "Unsplash reached its request limit. Try again later."
          : "Unsplash could not complete that request. Try again shortly." });
      }
      if (track) {
        await upstream.body?.cancel();
        return json(response, 200, {});
      }
      const result = await upstream.json() as { results: UpstreamPhoto[]; total_pages: number };
      const photos = result.results.map(photo => ({
        id: photo.id,
        description: photo.alt_description || photo.description || "Unsplash photo",
        thumbnail: photo.urls.small,
        url: photo.urls.regular,
        width: photo.width,
        height: photo.height,
        photographer: photo.user.name,
        profile: photo.user.links.html.replace(/^http:/, "https:"),
        page: photo.links.html.replace(/^http:/, "https:"),
        downloadLocation: photo.links.download_location,
      }));
      return json(response, 200, { photos, hasMore: page < Math.min(100, result.total_pages) });
    } catch {
      return json(response, 502, { message: "Unsplash is currently unreachable. Try again shortly." });
    }
  };
}
