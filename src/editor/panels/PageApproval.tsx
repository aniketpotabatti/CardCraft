import { useEffect, useState } from "react";
import { Button } from "../../app/ui";
import { captureProjectAssets, saveSnapshot } from "../../lib/idb";
import { useEditorStore } from "../../model/store";
import type { Slide } from "../../model/types";

async function revision(page: Slide) {
  const content = JSON.stringify({ ...page, reviewDecision: undefined });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function PageApproval({ page }: { page: Slide }) {
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void revision(page).then(value => { if (live) setHash(value); }).catch(() => { if (live) setError("Could not verify this revision."); });
    return () => { live = false; };
  }, [page]);
  const decide = async (status: "approved" | "changes") => {
    const { project } = useEditorStore.getState();
    setBusy(true);
    setError("");
    try {
      const snapshotId = crypto.randomUUID();
      const signature = await revision(page);
      await saveSnapshot({ id: snapshotId, name: (status === "approved" ? "Approved" : "Changes requested") + " · " + (page.name || "Page"),
        createdAt: Date.now(), project, assets: await captureProjectAssets(project) });
      const store = useEditorStore.getState();
      if (store.project.id === project.id && store.selectedSlideId === page.id)
        store.updateSlide({ reviewDecision: { status, revision: signature, snapshotId } });
    } catch { setError("Could not save this review revision."); }
    finally { setBusy(false); }
  };
  const decision = page.reviewDecision;
  return <section className="grid gap-2 border-b border-[var(--border-base)] p-3 text-xs">
    <strong>Page review</strong>
    <span role="status">{!decision ? "Awaiting review" : decision.status === "changes" ? "Changes requested" :
      !hash ? "Checking revision…" : decision.revision === hash ? "Approved" : "Changed since approval"}</span>
    <div className="flex gap-1"><Button disabled={busy} onClick={() => void decide("approved")}>Approve</Button>
      <Button disabled={busy} onClick={() => void decide("changes")}>Request changes</Button></div>
    {decision && <small>Compare the saved revision in History.</small>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
