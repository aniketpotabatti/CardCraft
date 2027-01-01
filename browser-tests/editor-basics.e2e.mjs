import { expect, test } from "@playwright/test";

const pageRow = (page, name) => page.getByRole("button", { name, exact: true })
  .and(page.locator('[aria-roledescription="sortable"]'));

async function openEditor(page) {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await pageRow(page, "Page 1").click();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
}

test("page actions delete the selected page, recover it after reload, and expose review sharing", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Add page", exact: true }).click();
  await page.getByRole("button", { name: "Actions for Page 2", exact: true }).click();
  await page.getByRole("menuitem", { name: "Rename page", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Rename page" });
  await dialog.getByLabel("Page name").fill("Launch cover");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Actions for Launch cover", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move to section" }).click();
  await page.getByLabel("Section name", { exact: true }).fill("Launch");
  await page.getByRole("dialog", { name: "Move page to section" }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Launch", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Actions for Launch cover", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete page" }).click();
  await expect(page.getByRole("button", { name: "Undo page deletion" })).toBeVisible();
  await expect(pageRow(page, "Page 1")).toHaveAttribute("aria-current", "page");
  await expect(pageRow(page, "Launch cover")).toHaveCount(0);
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Recently deleted (1)", exact: true }).click();
  await page.getByRole("button", { name: "Restore Launch cover" }).click();
  await expect(pageRow(page, "Launch cover")).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Open share and export menu", exact: true }).click();
  await page.getByRole("button", { name: "Collaborate", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open Live Collaboration Room" })).toBeVisible();
  await page.getByRole("button", { name: "Publish a review link" }).click();
  await expect(page.getByRole("dialog", { name: "Publish a review" })).toBeVisible();
});

test("marquee selects unlocked objects and clipboard operations preserve objects across pages", async ({ page }) => {
  await openEditor(page);
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.updateSlide({ width: 460, height: 300, layers: [], autoLayout: undefined });
    const add = (name, x) => {
      editor.addShape("rect", { name, x, y: 60, width: 45, height: 45 });
      return useEditorStore.getState().selectedLayerIds[0];
    };
    const first = add("First box", 70), second = add("Second box", 170), locked = add("Locked box", 270);
    editor.updateLayer(locked, { locked: true });
    editor.selectLayer(null);
    editor.setZoom(0.8);
    return [first, second, locked];
  });
  const canvas = page.locator(".konvajs-content");
  await expect.poll(async () => {
    const box = await canvas.boundingBox();
    return box ? box.width / box.height : 0;
  }).toBeCloseTo(460 / 300, 2);
  const bounds = await canvas.boundingBox();
  const move = (x, y) => page.mouse.move(bounds.x + x * bounds.width / 460, bounds.y + y * bounds.height / 300, { steps: 6 });
  await move(30, 35);
  await page.mouse.down();
  await move(340, 130);
  await expect(page.getByLabel("Selection rectangle")).toBeVisible();
  await page.mouse.up();
  const getSelected = () => page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds);
  await expect.poll(getSelected).toEqual(ids.slice(0, 2));
  await page.keyboard.press("Control+a");
  await expect.poll(getSelected).toEqual(ids.slice(0, 2));
  await page.evaluate(() => {
    const data = new DataTransfer();
    window.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    window.editorClipboard = data;
  });
  await page.getByRole("button", { name: "Add page", exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: window.editorClipboard, bubbles: true, cancelable: true })));
  await expect(page.getByRole("button", { name: "First box", exact: true })).toBeVisible();
  await page.keyboard.press("Control+Shift+v");
  const positions = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    return activeSlide(useEditorStore.getState()).layers.filter(layer => layer.name === "First box").map(layer => layer.x);
  });
  expect(positions).toHaveLength(2);
  expect(positions[1]).toBe(70);
  await page.evaluate(() => window.dispatchEvent(new ClipboardEvent("cut", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })));
  await expect(page.getByRole("button", { name: "First box", exact: true })).toHaveCount(1);
  await pageRow(page, "Page 1").click();
  await page.getByRole("button", { name: "Locked box", exact: true }).click();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("button", { name: "Locked box", exact: true })).toBeVisible();
});

test("page cap stays valid and referenced media cannot be deleted from another project", async ({ page }) => {
  await openEditor(page);
  const result = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const { createSlide, createProject } = await import("/src/model/document.ts");
    const { loadAsset, saveAsset, saveProject } = await import("/src/lib/idb.ts");
    const { isProjectDocument } = await import("/src/model/validation.ts");
    const state = useEditorStore.getState();
    const original = state.project;
    const other = createProject();
    other.slides[0].fills = [{ id: "paint", kind: "image", assetId: "used-elsewhere", visible: true, opacity: 1, color: "#ffffff" }];
    await saveAsset("used-elsewhere", new Blob(["image"], { type: "image/png" }));
    await saveAsset("unused", new Blob(["image"], { type: "image/png" }));
    await saveProject(other);
    state.replaceProject({ ...original, slides: Array.from({ length: 200 }, () => createSlide()) });
    state.addSlide();
    state.duplicateActiveSlide();
    const restored = useEditorStore.getState().project;
    const blocked = await state.deleteAsset("used-elsewhere");
    const removed = await state.deleteAsset("unused");
    return { blocked, removed, kept: !!await loadAsset("used-elsewhere"), deleted: !await loadAsset("unused"),
      pages: restored.slides.length, valid: isProjectDocument(restored) };
  });
  expect(result).toEqual({ blocked: false, removed: true, kept: true, deleted: true, pages: 200, valid: true });
  await expect(page.getByRole("button", { name: "Add page", exact: true })).toBeDisabled();
});

test("use a keyboard-opened layer menu to move a layer into and out of a frame", async ({ page }) => {
  await openEditor(page);
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [], autoLayout: undefined });
    state.addFrame(50, 50, 300, 300);
    const frame = useEditorStore.getState().selectedLayerIds[0];
    state.addShape("rect", { name: "Badge", x: 420, y: 120, width: 40, height: 40 });
    return { frame, child: useEditorStore.getState().selectedLayerIds[0] };
  });
  const actions = page.getByRole("button", { name: "Layer actions for Badge" });
  await actions.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move into frame" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("menuitem", { name: "Frame 1", exact: true }).click();
  const coordinates = () => page.evaluate(async id => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const child = activeSlide(useEditorStore.getState()).layers.find(layer => layer.id === id);
    return [child.x, child.y, child.parentId ?? null];
  }, ids.child);
  await expect.poll(coordinates).toEqual([420, 120, ids.frame]);
  await actions.click();
  await page.getByRole("menuitem", { name: "Move out of frame" }).click();
  await expect.poll(coordinates).toEqual([420, 120, null]);
});
