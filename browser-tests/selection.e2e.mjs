import { expect, test } from "@playwright/test";

test("nested selection distinguishes a frame click from a deep selection", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  const stage = page.locator(".konvajs-content");
  await stage.waitFor();
  const [frame, child] = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [], width: 400, height: 400, autoLayout: undefined });
    state.addFrame(20, 20, 260, 260);
    state.addShape("star", { x: 60, y: 60, width: 100, height: 100 });
    state.selectLayer(null);
    return activeSlide(useEditorStore.getState()).layers.map(layer => layer.id);
  });
  const selected = () => page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds);
  await expect(page.getByLabel("Current selection")).toHaveText(/Page/);
  const box = await stage.boundingBox();
  const x = box.x + box.width * 0.275, y = box.y + box.height * 0.275;
  await page.mouse.click(x, y);
  expect(await selected()).toEqual([frame]);
  await page.keyboard.press("Escape");
  await page.keyboard.down("Control");
  await page.mouse.click(x, y);
  await page.keyboard.up("Control");
  expect(await selected()).toEqual([child]);
  await page.keyboard.down("Shift");
  await page.mouse.click(x, y);
  await page.keyboard.up("Shift");
  expect(await selected()).toEqual([]);
});

test("page list opens the editor and background, workspace and Escape clear layer selection", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.getByTitle("Add page", { exact: true }).first().click();
  await expect(page.locator(".konvajs-content")).toBeVisible();
  const pageRows = page.locator("button[aria-current=page]");
  await expect(pageRows.first()).toBeVisible();
  const firstPage = pageRows.first().locator("..").getByRole("button").first();
  await firstPage.click();
  await expect(firstPage).toHaveAttribute("aria-current", "page");
  const selected = () => page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds);
  const target = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [], width: 400, height: 400, autoLayout: undefined, watermark: { ...state.project.slides[0].watermark, enabled: false } });
    state.addShape("rect", { x: 20, y: 20, width: 100, height: 100 });
    return useEditorStore.getState().selectedLayerIds[0];
  });
  const stage = page.locator(".konvajs-content");
  await page.getByLabel("Current selection").filter({ hasText: "Rectangle" }).waitFor();
  await expect.poll(async () => (await stage.boundingBox()).width / (await stage.boundingBox()).height).toBeCloseTo(1);
  const box = await stage.boundingBox();
  const pick = () => page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.15);
  await page.mouse.click(box.x + box.width * 0.82, box.y + box.height * 0.82);
  expect(await selected()).toEqual([]);
  await pick();
  expect(await selected()).toEqual([target]);
  await page.keyboard.press("Escape");
  expect(await selected()).toEqual([]);
  await pick();
  const workspace = await page.getByLabel("Canvas workspace").boundingBox();
  await page.mouse.click(workspace.x + 8, workspace.y + 12);
  expect(await selected()).toEqual([]);
});

test("a named frame exposes child spacing and a path back to its page", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [], name: "Cover", autoLayout: undefined });
    state.addFrame(20, 20, 260, 260);
  });
  const name = page.getByLabel("Frame name", { exact: true });
  await name.fill("Caption");
  await name.press("Enter");
  await page.getByRole("combobox").filter({ has: page.locator('option[value="free"]') }).selectOption("grid");
  await page.getByLabel("Padding left", { exact: true }).fill("24");
  await page.getByLabel("Grid columns", { exact: true }).fill("3");
  await page.getByLabel("Grid columns", { exact: true }).press("Enter");
  const frame = await page.evaluate(async () => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    return activeSlide(useEditorStore.getState()).layers[0];
  });
  expect(frame.name).toBe("Caption");
  expect(frame.autoLayout).toMatchObject({ flow: "grid", paddingLeft: 24, gridColumns: 3 });
  await page.getByRole("navigation", { name: "Selection path" }).getByRole("button", { name: "Cover" }).click();
  await expect(page.getByLabel("Page name", { exact: true })).toHaveValue("Cover");
});

test("selection colors narrow a mixed selection to matching layers", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [] });
    const ids = [];
    for (const fill of ["#123456", "#123456", "#abcdef"]) {
      state.addShape("rect", { x: 10, y: 10, width: 30, height: 30 });
      const id = useEditorStore.getState().selectedLayerIds[0];
      state.updateLayer(id, { fill });
      ids.push(id);
    }
    state.selectLayers(ids);
    return ids;
  });
  await page.getByTitle("Select layers using #123456").click();
  const selected = await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds);
  expect(selected.sort()).toEqual(ids.slice(0, 2).sort());
});
