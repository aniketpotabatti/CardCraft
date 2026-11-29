import { useEffect, useRef, useState, type FormEvent } from "react";
import { nanoid } from "nanoid";
import { Search } from "lucide-react";
import { Button, Input } from "../../app/ui";
import { assetSource, stockAssetBlob, type UnsplashAttribution, type UnsplashPhoto } from "../../lib/asset-source";
import { saveAsset } from "../../lib/idb";
import { useEditorStore } from "../../model/store";

async function requestStock<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/unsplash/${path}`, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.message ?? "Stock photo search is unavailable on this server.");
  return data as T;
}

function creditedUrl(link: string) {
  const url = new URL(link);
  url.searchParams.set("utm_source", "cardcraft");
  url.searchParams.set("utm_medium", "referral");
  return url.href;
}

export function StockCredit({ photo }: { photo: UnsplashAttribution }) {
  return <p className="break-words text-[10px] leading-snug text-[var(--text-secondary)]">
    Photo by <a className="underline underline-offset-2" href={creditedUrl(photo.profile)} target="_blank" rel="noreferrer">{photo.photographer}</a>
    {" on "}<a className="underline underline-offset-2" href={creditedUrl(photo.page)} target="_blank" rel="noreferrer">Unsplash</a>
  </p>;
}

export function StockPhotos({ active, query, onQueryChange }: { active: boolean; query: string; onQueryChange: (query: string) => void }) {
  const [result, setResult] = useState<{ query: string; page: number; photos: UnsplashPhoto[]; hasMore: boolean }>();
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const searchRequest = useRef<AbortController | undefined>(undefined);
  const placementRequest = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    searchRequest.current?.abort();
    placementRequest.current?.abort();
  }, []);

  const search = async (term: string, page: number) => {
    searchRequest.current?.abort();
    const request = new AbortController();
    searchRequest.current = request;
    setLoading(true);
    setError("");
    if (page === 1) setResult(undefined);
    try {
      const data = await requestStock<{ photos: UnsplashPhoto[]; hasMore: boolean }>(
        "search?" + new URLSearchParams({ q: term, page: String(page) }), { signal: request.signal },
      );
      if (request.signal.aborted) return;
      setResult(previous => ({
        query: term,
        page,
        hasMore: data.hasMore,
        photos: page === 1 ? data.photos : [...new Map([...(previous?.photos ?? []), ...data.photos].map(photo => [photo.id, photo])).values()],
      }));
    } catch (error) {
      if (!request.signal.aborted) setError(error instanceof Error ? error.message : "Could not load stock photos.");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (query.trim()) void search(query.trim(), 1);
  };

  const add = async (photo: UnsplashPhoto) => {
    if (placementRequest.current) return;
    const request = new AbortController();
    const { project, selectedSlideId } = useEditorStore.getState();
    placementRequest.current = request;
    setAdding(photo.id);
    setError("");
    setStatus("");
    try {
      const blob = stockAssetBlob(photo);
      const source = await assetSource(blob);
      const params = new URLSearchParams({ id: photo.id });
      if (photo.downloadLocation) params.set("location", photo.downloadLocation);
      await requestStock("download?" + params, { method: "POST", signal: request.signal });
      request.signal.throwIfAborted();
      const id = nanoid();
      await saveAsset(id, blob);
      request.signal.throwIfAborted();
      const editor = useEditorStore.getState();
      if (editor.project.id !== project.id || !editor.project.slides.some(page => page.id === selectedSlideId)) {
        throw new Error("The original page is unavailable. Open a page and try adding the photo again.");
      }
      editor.registerAsset(id, source);
      editor.placeImage(id, undefined, undefined, selectedSlideId);
      setStatus("Photo added to your design.");
    } catch (error) {
      if (!request.signal.aborted) setError(error instanceof Error ? error.message : "Could not add this photo.");
    } finally {
      if (!request.signal.aborted) setAdding(undefined);
      placementRequest.current = undefined;
    }
  };

  return <div className={active ? "grid gap-3" : "hidden"}>
    <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5" onSubmit={submit}>
      <Input value={query} onChange={event => onQueryChange(event.target.value)} maxLength={100}
        placeholder="Search Unsplash" aria-label="Search Unsplash" data-workspace-search={active ? "" : undefined} />
      <Button type="submit" aria-label="Find stock photos" disabled={!query.trim()}><Search size={15} /></Button>
    </form>
    {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
    {status && <p role="status" className="text-xs text-[var(--text-muted)]">{status}</p>}
    {!result && !loading && !error && <p className="text-xs text-[var(--text-muted)]">Search for a subject, color, or mood to find photos for your design.</p>}
    {result?.photos.length === 0 && <p className="text-xs text-[var(--text-muted)]">No photos found for “{result.query}”.</p>}
    {result && <div className="grid grid-cols-2 gap-2">
      {result.photos.map(photo => <article key={photo.id} className="overflow-hidden rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface-elevated)]">
        <button type="button" disabled={Boolean(adding)} aria-label={`Add ${photo.description} to design`} onClick={() => void add(photo)}
          className="relative block aspect-square w-full overflow-hidden bg-[var(--bg-input)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-500">
          <img src={photo.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
          {adding === photo.id && <span role="status" className="absolute inset-x-0 bottom-0 bg-black/75 p-1 text-xs text-white">Adding photo…</span>}
        </button>
        <div className="p-1.5"><StockCredit photo={photo} /></div>
      </article>)}
    </div>}
    {loading && <p role="status" className="text-xs text-[var(--text-muted)]">Searching Unsplash…</p>}
    {result?.hasMore && <Button disabled={loading} onClick={() => void search(result.query, result.page + 1)}>Load more photos</Button>}
  </div>;
}
