import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import { reviewMiddleware } from "./review-server.ts";

it("keeps published designs immutable and enforces view and comment capabilities on the server", async () => {
  const directory = await mkdtemp(join(tmpdir(), "cardcraft-review-"));
  try {
    const key = "publish-test-key";
    const middleware = reviewMiddleware(key, directory);
    const run = async (url: string, method: string, token: string, payload?: unknown) => {
      const stream = Readable.from(payload === undefined ? [] : [Buffer.from(JSON.stringify(payload))]);
      Object.assign(stream, { url, method, headers: { authorization: `Bearer ${token}` } });
      const writeHead = vi.fn(), end = vi.fn();
      await middleware(stream as IncomingMessage, { writeHead, end } as unknown as ServerResponse, vi.fn());
      return { status: writeHead.mock.calls[0][0], body: JSON.parse(end.mock.calls[0][0]) };
    };
    const project = { id: "draft", slides: [{ id: "page" }] };
    expect((await run("/api/reviews", "POST", "wrong", { project, assets: {} })).status).toBe(403);
    const published = await run("/api/reviews", "POST", key, { project, assets: {} });
    expect(published.status).toBe(201);
    const path = "/api/reviews/" + published.body.id;
    const view = published.body.view, comment = published.body.comment;
    expect((await run(path, "GET", "wrong")).status).toBe(403);
    expect((await run(path, "GET", view)).body.canComment).toBe(false);
    const note = { body: "Please revise the headline", pageId: "page", decision: "changes" };
    expect((await run(path + "/comments", "POST", view, note)).status).toBe(403);
    expect((await run(path, "POST", comment, { project: { ...project, slides: [] } })).status).toBe(405);
    expect((await run(path + "/comments", "POST", comment, note)).status).toBe(201);
    const viewed = await run(path, "GET", view);
    expect(viewed.body.comments[0]).toMatchObject(note);
    expect(viewed.body.project).toEqual(project);
    expect(viewed.body).not.toHaveProperty("comment");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
