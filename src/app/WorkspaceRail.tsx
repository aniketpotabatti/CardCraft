import { FileStack, FolderOpen, Sparkles } from "lucide-react";

export type WorkspacePanelId = "file" | "assets" | "assistant";
export const WORKSPACE_TOOLS: { id: WorkspacePanelId; label: string; icon: typeof FileStack }[] = [
  { id: "file", label: "File", icon: FileStack },
  { id: "assets", label: "Assets", icon: FolderOpen },
  { id: "assistant", label: "Assistant", icon: Sparkles },
];

export function WorkspaceRail({ activeLeftPanel, leftPanelOpen, assistantFloating, selectWorkspacePanel }: {
  activeLeftPanel: WorkspacePanelId;
  leftPanelOpen: boolean;
  assistantFloating: boolean;
  selectWorkspacePanel: (panel: WorkspacePanelId) => void;
}) {
  return (
    <aside
      className="z-10 flex w-12 shrink-0 flex-col items-center rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)] py-3 shadow-[var(--shadow-panel)]"
      aria-label="Workspace tools"
    >
      <nav className="grid w-full gap-1.5 px-1.5" aria-label="Open workspace panel">
        {WORKSPACE_TOOLS.map(({ id, label, icon: Icon }) => (
          <div key={id}>
            <button
              type="button"
              onClick={() => selectWorkspacePanel(id)}
              title={label}
              aria-label={label}
              data-workspace-rail={id}
              aria-pressed={activeLeftPanel === id || (id === "assistant" && assistantFloating)}
              aria-expanded={(leftPanelOpen && activeLeftPanel === id) || (id === "assistant" && assistantFloating)}
              className={`grid size-9 place-items-center rounded-xl transition-all ${
                (activeLeftPanel === id && leftPanelOpen) || (id === "assistant" && assistantFloating)
                  ? "bg-[#0c8ce9] text-white shadow-sm"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
              }`}
            >
              <Icon className="size-4" />
            </button>
          </div>
        ))}
      </nav>
    </aside>
  );
}
