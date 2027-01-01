import { expect, test } from "@playwright/test";

test("numeric stroke weight renders, undoes, and persists beyond the slider range", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  const id = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.addShape("line");
    const id = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(id, { stroke: "#000000", strokeWidth: 2 });
    return id;
  });
  const field = page.getByRole("spinbutton", { name: "Stroke Width" });
  const rendered = () => page.evaluate(async id => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    return getStudioStage()?.findOne("#" + id)?.strokeWidth();
  }, id);
  for (const width of [42, 56, 80.25]) {
    await field.fill(String(width));
    await field.press("Enter");
    await expect.poll(rendered).toBe(width);
  }
  await page.keyboard.press("Control+z");
  await expect(field).toHaveValue("56");
  await page.keyboard.press("Control+Shift+z");
  await expect(field).toHaveValue("80.25");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  await expect(field).toHaveValue("80.25");
  await expect.poll(rendered).toBe(80.25);
});

async function selection(page) {
  return page.evaluate(async () => {
    const { activeLayers, useEditorStore } = await import("/src/model/store.ts");
    return activeLayers(useEditorStore.getState()).map(layer => ({ id: layer.id, x: layer.x }));
  });
}

test("dragging an unselected ellipse saves its top-left position and undoes in one step", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  const canvas = page.locator(".konvajs-content");
  await canvas.waitFor();
  const id = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const s = useEditorStore.getState();
    s.setSnapToGrid(false);
    s.addShape("ellipse");
    const id = useEditorStore.getState().selectedLayerIds[0];
    s.updateLayer(id, { x: 150, y: 300, width: 180, height: 150 });
    s.selectLayer(null);
    return id;
  });
  const metrics = await page.evaluate(async id => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    const node = getStudioStage().findOne("#" + id);
    return { ...node.getAbsolutePosition(), scale: node.getAbsoluteScale().x };
  }, id);
  const box = await canvas.boundingBox();
  const x = box.x + metrics.x;
  const y = box.y + metrics.y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 32, y + 20, { steps: 5 });
  await page.mouse.up();
  const [moved] = await selection(page);
  expect(moved.id).toBe(id);
  expect(Math.abs(moved.x - (150 + 32 / metrics.scale))).toBeLessThan(3);
  await page.keyboard.press("Control+z");
  expect(await selection(page)).toEqual([{ id, x: 150 }]);
});

test("one undo restores a multi-selection nudge and locked layers stay in place", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const s = useEditorStore.getState();
    const ids = [];
    for (let i = 0; i < 3; i++) {
      s.addText();
      ids.push(useEditorStore.getState().selectedLayerIds[0]);
    }
    s.updateLayer(ids[2], { locked: true });
    s.selectLayers(ids);
  });
  const before = await selection(page);
  await page.keyboard.press("ArrowLeft");
  expect(await selection(page)).toEqual(before.map((layer, i) => ({ ...layer, x: layer.x - (i < 2 ? 1 : 0) })));
  await page.keyboard.press("Control+z");
  expect(await selection(page)).toEqual(before);
});

test("compact inspector opens from keyboard and keeps text entry local", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 720 });
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("c");
  const editor = page.getByRole("textbox", { name: "New comment" });
  await expect(editor).toBeInViewport();
  await editor.fill("Inspect the heading");
  await editor.press("End");
  await editor.press("Backspace");
  await expect(editor).toHaveValue("Inspect the headin");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByText("Inspect the headin", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(page.getByRole("button", { name: "Design", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("draw a frame, undo and redo a keyboard move, then post and resolve a pin", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("f");
  const canvas = page.locator(".konvajs-content");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  const x = box.x + box.width * 0.25;
  const y = box.y + box.height * 0.25;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 45, { steps: 4 });
  await page.mouse.up();
  const original = await selection(page);
  expect(original).toHaveLength(1);
  await page.keyboard.press("Shift+ArrowRight");
  const moved = [{ ...original[0], x: original[0].x + 10 }];
  expect(await selection(page)).toEqual(moved);
  await page.keyboard.press("Control+z");
  expect(await selection(page)).toEqual(original);
  await page.keyboard.press("Control+Shift+z");
  expect(await selection(page)).toEqual(moved);
  await page.getByTitle("Comments (C)").click();
  await page.mouse.click(x, y);
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("Check this margin");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await page.keyboard.press("Delete");
  expect(await selection(page)).toEqual(moved);
  await page.keyboard.press("Escape");
  const pin = page.getByRole("button", { name: "Comment 1: Check this margin" });
  await pin.click();
  await expect(pin).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Resolve comment" }).click();
  await expect(pin).toHaveCount(0);
  await page.getByRole("button", { name: "Reopen comment" }).click();
  await expect(pin).toBeVisible();
});
