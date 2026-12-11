import { expect, it, vi } from "vitest";
import { createProject } from "../model/document";
import { loadProject } from "../lib/idb";
import { useEditorStore } from "../model/store";

vi.mock("../lib/idb", async load => ({
  ...await load<typeof import("../lib/idb")>(),
  loadProject: vi.fn(),
  loadAllAssets: vi.fn().mockResolvedValue({}),
  loadAllAssetMetadata: vi.fn().mockResolvedValue({}),
  loadBrandKits: vi.fn().mockResolvedValue([]),
  saveProject: vi.fn().mockResolvedValue(undefined),
}));

it("opens a late saved project if the user has not edited the provisional page", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const initial = useEditorStore.getState();
  const saved = createProject();
  let finish!: (project: typeof saved) => void;
  vi.mocked(loadProject).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  try {
    const restoring = initial.hydrate();
    await vi.advanceTimersByTimeAsync(7100);
    useEditorStore.setState({ hydrated: true });
    finish(saved);
    await restoring;
    expect(useEditorStore.getState().project.id).toBe(saved.id);
  } finally {
    useEditorStore.setState(initial);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
