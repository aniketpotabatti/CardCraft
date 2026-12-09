import { useEffect, useState } from "react";
import { Button, Field, Input, Modal, NativeSelect } from "../../app/ui";
import { assetSource } from "../../lib/asset-source";
import { captureProjectAssets } from "../../lib/idb";
import { pageName } from "../../model/names";
import { useEditorStore } from "../../model/store";
import type { Project } from "../../model/types";
import { isProjectDocument } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

type Note = { id: string; pageId: string; author: string; body: string; createdAt: number; decision?: "approved" | "changes" };
type SharedReview = { project: Project; assets: Record<string, string>; canComment: boolean; comments: Note[] };

async function request<T>(path: string, token: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST", signal,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.message ?? "Review sharing is unavailable.");
  return data;
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function PublishReview({ close }: { close: () => void }) {
  const project = useEditorStore(state => state.project);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [links, setLinks] = useState<{ view: string; comment: string }>();
  const publish = async () => {
    setBusy(true); setError("");
    try {
      const activePages = new Set(project.slides.map(page => page.id));
      const snapshot = { ...project, deletedPages: undefined,
        comments: project.comments?.filter(comment => activePages.has(comment.slideId)) };
      const blobs = await captureProjectAssets(snapshot);
      if (Object.values(blobs).reduce((sum, blob) => sum + blob.size, 0) > 11 * 1024 * 1024) throw new Error("The project assets exceed the review upload limit.");
      const assets = Object.fromEntries(await Promise.all(Object.entries(blobs).map(async ([id, blob]) => [id, await dataUrl(blob)])));
      const result = await request<{ id: string; view: string; comment: string }>("/api/reviews", key, { project: snapshot, assets });
      const link = (token: string) => {
        const url = new URL(location.pathname, location.origin);
        url.hash = new URLSearchParams({ review: result.id, access: token }).toString();
        return url.href;
      };
      setLinks({ view: link(result.view), comment: link(result.comment) });
      setKey("");
    } catch (error) { setError(error instanceof Error ? error.message : "Review could not be published."); }
    finally { setBusy(false); }
  };
  return <Modal open title="Publish a review" onOpenChange={open => { if (!open && !busy) close(); }}>
    <div className="grid gap-3">
      <p className="text-xs text-[var(--text-muted)]">Publish a snapshot and choose which link to share. The comment link can post feedback on individual pages.</p>
      {links ? <>
        <Field label="View link"><Input readOnly value={links.view} onFocus={event => event.currentTarget.select()} /></Field>
        <Field label="Comment link"><Input readOnly value={links.comment} onFocus={event => event.currentTarget.select()} /></Field>
      </> : <form className="grid gap-2" onSubmit={event => { event.preventDefault(); if (!busy && key) void publish(); }}>
        <Field label="Review publishing key"><Input type="password" value={key} onChange={event => setKey(event.target.value)} maxLength={512} /></Field>
        <Button type="submit" variant="accent" disabled={busy || !key}>{busy ? "Publishing…" : "Publish snapshot"}</Button>
      </form>}
      {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
      <Button onClick={close} disabled={busy}>Done</Button>
    </div>
  </Modal>;
}

export function SharedReviewPage({ id, token }: { id: string; token: string }) {
  const [data, setData] = useState<SharedReview>();
  const [assets, setAssets] = useState<Record<string, { url: string }>>({});
  const [pageId, setPageId] = useState("");
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [decision, setDecision] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/api/reviews/${id}`;
  useEffect(() => {
    const controller = new AbortController();
    const objectUrls = new Set<string>();
    const faces = new Set<FontFace>();
    void request<SharedReview>(path, token, undefined, controller.signal).then(async next => {
      if (!isProjectDocument(next.project)) throw new Error("This review contains an unsupported design.");
      const sources = Object.fromEntries((await Promise.all(Object.entries(next.assets).map(async ([assetId, value]) => {
        if (typeof value !== "string" || !value.startsWith("data:")) return null;
        try {
          const result = await fetch(value, { signal: controller.signal });
          const source = await assetSource(await result.blob());
          if (source.url.startsWith("blob:")) {
            if (controller.signal.aborted) URL.revokeObjectURL(source.url); else objectUrls.add(source.url);
          }
          return [assetId, source] as const;
        } catch { return null; }
      }))).flatMap(entry => entry ? [entry] : []));
      if (controller.signal.aborted) return;
      for (const font of next.project.fonts ?? []) {
        const url = sources[font.assetId]?.url;
        if (!url?.startsWith("blob:")) continue;
        const face = new FontFace(font.family, `url("${url}")`);
        faces.add(face);
        document.fonts.add(face);
        void face.load().catch(() => undefined);
      }
      setAssets(sources);
      setData(next);
      setPageId(next.project.slides[0].id);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "The review could not be opened.");
    });
    return () => {
      controller.abort();
      faces.forEach(face => document.fonts.delete(face));
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [path, token]);
  const page = data?.project.slides.find(item => item.id === pageId);
  return <main className="mx-auto grid min-h-svh max-w-7xl content-start gap-4 p-4 text-[var(--text-main)] sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-lg font-semibold">{data?.project.name ?? "Shared review"}</h1>
      {data && <p className="text-xs text-[var(--text-muted)]">{data.canComment ? "Can comment" : "View only"}</p>}
    </div>
    {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
    {!data && !error && <p role="status" className="text-xs">Opening review…</p>}
    {data && page && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="grid content-start gap-3">
        <Field label="Review page"><NativeSelect disabled={busy} value={page.id} onChange={event => { setPageId(event.target.value); setDecision(""); setBody(""); }}>
          {data.project.slides.map((item, index) => <option key={item.id} value={item.id}>{pageName(item, index)}</option>)}
        </NativeSelect></Field>
        <SlidePreview slide={page} assetsOverride={assets} className="h-[min(68vh,760px)] w-full border border-[var(--border-base)]" />
      </div>
      <section className="grid content-start gap-3 rounded-xl border border-[var(--border-base)] p-3">
        <h2 className="text-sm font-semibold">Page comments</h2>
        {data.comments.filter(note => note.pageId === page.id).map(note => <article key={note.id} className="grid gap-1 rounded border border-[var(--border-base)] p-2 text-xs">
          <strong>{note.author}{note.decision === "approved" ? " · Approved this revision" : note.decision === "changes" ? " · Requested changes" : ""}</strong><p className="whitespace-pre-wrap break-words">{note.body}</p>
        </article>)}
        {data.canComment && <form className="grid gap-2" onSubmit={async event => {
          event.preventDefault();
          if ((!body.trim() && !decision) || busy) return;
          setBusy(true); setError("");
          try {
            const note = await request<Note>(path + "/comments", token, { pageId: page.id, body: body.trim() || (decision === "approved" ? "Approved" : "Changes requested"), author, decision });
            setData(previous => previous ? { ...previous, comments: [...previous.comments, note] } : previous);
            setBody("");
            setDecision("");
          } catch (error) { setError(error instanceof Error ? error.message : "Comment could not be posted."); }
          finally { setBusy(false); }
        }}>
          <Field label="Your name"><Input value={author} maxLength={60} onChange={event => setAuthor(event.target.value)} /></Field>
          <Field label="Feedback type"><NativeSelect value={decision} onChange={event => setDecision(event.target.value)}>
            <option value="">Comment</option><option value="approved">Approve revision</option><option value="changes">Request changes</option>
          </NativeSelect></Field>
          <Field label="Comment"><textarea className="rounded border border-[var(--border-base)] bg-[var(--bg-input)] p-2 text-xs"
            maxLength={2000} value={body} onChange={event => setBody(event.target.value)} /></Field>
          <Button variant="accent" type="submit" disabled={(!body.trim() && !decision) || busy}>{decision ? "Submit decision" : "Post comment"}</Button>
        </form>}
      </section>
    </div>}
  </main>;
}
