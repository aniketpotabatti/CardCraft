import { useEffect, useRef, useState } from "react";
import {
  FileDown,
  FileUp,
  Share2,
  Users,
} from "lucide-react";
import { Button } from "../../app/ui";
import { copyActivePngToClipboard } from "../../export/png";

interface ShareMenuProps {
  onExport: () => void;
  onSaveFile: () => void;
  onImportFile?: () => void;
  onBeforeExport?: () => Promise<(() => void) | undefined>;
  onOpenCollaboration?: () => void;
  onPublishReview?: () => void;
  className?: string;
}

export function ShareMenu({
  onExport, onSaveFile,
  onImportFile,
  onBeforeExport,
  onOpenCollaboration,
  onPublishReview,
  className = "",
}: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"export" | "collaborate" | "file">("export");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const run = async (task: () => Promise<{ clamped: boolean }>, successMsg = "Exported successfully.") => {
    let restoreCanvas: (() => void) | undefined;
    setBusy(true);
    setMessage(null);
    setOpen(false);
    try {
      restoreCanvas = await onBeforeExport?.();
      const { clamped } = await task();
      setMessage(clamped ? "Exported (resolution clamped to safe limits)." : successMsg);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Operation failed");
    } finally {
      restoreCanvas?.();
      setBusy(false);
      setTimeout(() => setMessage(null), 4000);
    }
  };

  return (
    <div ref={menuRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={busy}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Open share and export menu"
        className="flex h-8 items-center gap-1.5 rounded-lg bg-[#0c8ce9] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0b7ecf] active:scale-[0.98] disabled:opacity-50"
      >
        <Share2 className="size-3.5" />
        <span>Share</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Share and export actions"
          className="ui-popover ui-popover--top-right absolute right-0 top-full z-50 mt-2 w-80 rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)] p-3 text-[var(--text-main)] shadow-2xl animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Header tabs */}
          <div className="flex items-center rounded-xl bg-[var(--bg-surface-elevated)] p-1 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("export")}
              className={`flex-1 rounded-lg py-1 transition ${
                activeTab === "export"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("collaborate")}
              className={`flex-1 rounded-lg py-1 transition ${
                activeTab === "collaborate"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              Collaborate
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("file")}
              className={`flex-1 rounded-lg py-1 transition ${
                activeTab === "file"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              Project
            </button>
          </div>

          {activeTab === "export" && (
            <div className="mt-3 space-y-3">
              <Button variant="accent" onClick={() => { setOpen(false); onExport(); }}>Export…</Button>
              <Button onClick={() => void run(() => copyActivePngToClipboard(1), "Image copied.")}>Copy page as image</Button>
            </div>
          )}
          {activeTab === "collaborate" && (
            <div className="mt-3 space-y-3">
              <div className="rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface-elevated)]/40 p-3">
                <div className="flex items-center gap-2">
                  <div className="grid size-8 place-items-center rounded-lg bg-sky-500/10 text-sky-500">
                    <Users className="size-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-[var(--text-main)]">Live Collaboration</h3>
                    <p className="text-[10px] text-[var(--text-muted)]">Design together with your team in real time</p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  <Button
                    variant="accent"
                    className="w-full justify-center h-8 text-xs font-semibold"
                    onClick={() => {
                      setOpen(false);
                      onOpenCollaboration?.();
                    }}
                  >
                    Open Live Collaboration Room
                  </Button>

                  <button
                    type="button"
                    onClick={() => { setOpen(false); onPublishReview?.(); }}
                    disabled={!onPublishReview}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface)] py-1.5 text-xs text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                  >
                    <Share2 className="size-3.5" />
                    <span>Publish a review link</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "file" && (
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSaveFile();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-[var(--bg-surface-elevated)]"
              >
                <div className="flex size-7 items-center justify-center rounded-lg bg-purple-500/10 text-purple-500">
                  <FileDown className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[var(--text-main)]">Save Project File</div>
                  <div className="text-[10px] text-[var(--text-muted)]">Download portable .cardcraft bundle</div>
                </div>
              </button>

              {onImportFile && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onImportFile();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-[var(--bg-surface-elevated)]"
                >
                  <div className="flex size-7 items-center justify-center rounded-lg bg-slate-500/10 text-slate-400">
                    <FileUp className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[var(--text-main)]">Open Project File</div>
                    <div className="text-[10px] text-[var(--text-muted)]">Restore from .cardcraft file</div>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {message && (
        <div
          role="status"
          className="ui-popover ui-popover--top-right absolute right-0 top-full mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg animate-in fade-in"
        >
          {message}
        </div>
      )}
    </div>
  );
}
