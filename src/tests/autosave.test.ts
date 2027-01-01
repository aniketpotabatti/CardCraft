import { expect, it, vi } from "vitest";
import { saveProject } from "../lib/idb";
import { useEditorStore } from "../model/store";

vi.mock("../lib/idb", async (load) => ({
  ...await load<typeof import("../lib/idb")>(),
  saveProject: vi.fn().mockResolvedValue(undefined),
}));

it("writes the pending edit and the newly active project together on switch", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("localStorage", { setItem: vi.fn(), removeItem: vi.fn(), getItem: () => null });
  const initial = useEditorStore.getState();
  try {
    useEditorStore.setState({ hydrated: true });
    initial.setProjectName("Last edit before switch");
    const outgoing = useEditorStore.getState().project;
    initial.replaceProject({ ...outgoing, id: "second-project", name: "Second project" });
    const incoming = useEditorStore.getState().project;
    await vi.advanceTimersByTimeAsync(401);
    expect(saveProject).toHaveBeenCalledTimes(1);
    expect(saveProject).toHaveBeenCalledWith(incoming, outgoing);
  } finally {
    useEditorStore.setState(initial);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
