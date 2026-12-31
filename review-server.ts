import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

type Review = { view: string; comment: string; project: { id: string; slides: { id: string }[] }; assets: Record<string, string> };
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const matches = (value: string, digest: string) => /^[\da-f]{64}$/.test(digest) && timingSafeEqual(Buffer.from(hash(value)), Buffer.from(digest));

function respond(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(body));
}

async function readBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new Error("The request is too large.");
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function reviewMiddleware(publishKey?: string, directory = ".cardcraft-reviews") {
  const owner = publishKey ? hash(publishKey) : undefined;
  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const path = request.url?.split("?")[0] ?? "";
    if (!path.startsWith("/api/reviews")) return next();
    if (!owner) return respond(response, 503, { message: "Review sharing is not configured on this server." });
    if (request.headers["sec-fetch-site"] === "cross-site") return respond(response, 403, { message: "Open the CardCraft review link." });
    const accessToken = request.headers.authorization?.match(/^Bearer (.{1,512})$/)?.[1] ?? "";
    try {
      if (path === "/api/reviews" && request.method === "POST") {
        if (!matches(accessToken, owner)) return respond(response, 403, { message: "The review publishing key was rejected." });
        const data = await readBody(request, 16 * 1024 * 1024);
        if (!data?.project || !Array.isArray(data.project.slides) || !data.project.slides.length || data.project.slides.length > 200 ||
          !data.project.slides.every((page: { id?: unknown }) => typeof page?.id === "string") ||
          !data.assets || typeof data.assets !== "object") return respond(response, 400, { message: "The project cannot be published." });
        const id = randomBytes(16).toString("hex");
        const view = token(), comment = token();
        const folder = join(directory, id);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, "snapshot.json"), JSON.stringify({ view: hash(view), comment: hash(comment), project: data.project, assets: data.assets }), { flag: "wx" });
        return respond(response, 201, { id, view, comment });
      }
      const route = path.match(/^\/api\/reviews\/([\da-f]{32})(\/comments)?$/);
      if (!route) return respond(response, 404, { message: "Review not found." });
      const folder = join(directory, route[1]);
      const review = JSON.parse(await readFile(join(folder, "snapshot.json"), "utf8")) as Review;
      const canComment = matches(accessToken, review.comment);
      if (!canComment && !matches(accessToken, review.view)) return respond(response, 403, { message: "This review link is invalid." });
      if (request.method === "GET" && !route[2]) {
        const files = (await readdir(folder)).filter(name => /^comment-[\da-f]+\.json$/.test(name));
        const comments = (await Promise.all(files.map(async name => {
          try { return JSON.parse(await readFile(join(folder, name), "utf8")); }
          catch (error) { if (error instanceof SyntaxError) return null; throw error; }
        }))).filter(Boolean);
        return respond(response, 200, { project: review.project, assets: review.assets, canComment,
          comments: comments.sort((a, b) => a.createdAt - b.createdAt) });
      }
      if (request.method !== "POST" || !route[2]) return respond(response, 405, { message: "This review is a shared snapshot." });
      if (!canComment) return respond(response, 403, { message: "This link can only view the review." });
      if ((await readdir(folder)).length >= 1001) return respond(response, 429, { message: "This review reached its comment limit." });
      const data = await readBody(request, 8_192);
      const body = typeof data?.body === "string" ? data.body.trim() : "";
      const author = typeof data?.author === "string" ? data.author.trim().slice(0, 60) : "";
      if (!body || body.length > 2000 || !review.project.slides.some(page => page.id === data.pageId)) {
        return respond(response, 400, { message: "Choose a page and enter a comment of up to 2000 characters." });
      }
      const id = randomBytes(16).toString("hex");
      const decision = data.decision === "approved" || data.decision === "changes" ? data.decision : undefined;
      const note = { id, pageId: data.pageId, body, decision, author: author || "Reviewer", createdAt: Date.now() };
      await writeFile(join(folder, `comment-${id}.json`), JSON.stringify(note), { flag: "wx" });
      return respond(response, 201, note);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return respond(response, 404, { message: "Review not found." });
      if (error instanceof SyntaxError || (error instanceof Error && error.message === "The request is too large.")) {
        return respond(response, 400, { message: "The review request is invalid or too large." });
      }
      console.error("Review storage failed", error);
      return respond(response, 500, { message: "The review could not be saved or opened." });
    }
  };
}
