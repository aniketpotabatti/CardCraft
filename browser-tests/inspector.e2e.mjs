import { expect, test } from "@playwright/test";

async function addVector(page) {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  return page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.addShape("line");
    const id = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(id, { x: 100.25, y: 100.75, width: 246.37, height: 110, strokeWidth: 56, stroke: "#ffffff", strokeOpacity: 1 });
    return id;
  });
}

async function rendered(page, id) {
  return page.evaluate(async id => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    const node = getStudioStage()?.findOne("#" + id);
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const effect = activeSlide(useEditorStore.getState()).layers.find(layer => layer.id === id)?.effects?.find(item => item.kind === "drop-shadow");
    return node && { opacity: node.opacity(), stroke: node.stroke()?.replaceAll(" ", "") ?? null, blur: effect?.blur ?? node.shadowBlur(),
      shadow: effect?.visible ?? Boolean(node.hasShadow()), offset: effect?.y ?? node.shadowOffsetY(), width: node.width(), x: node.x() };
  }, id);
}

test("paint visibility, layer opacity, crisp shadows and fractional dimensions survive reload", async ({ page }) => {
  const id = await addVector(page);
  const opacity = page.getByRole("spinbutton", { name: "Layer Opacity" });
  await opacity.fill("69");
  await opacity.press("Enter");
  await page.getByLabel("Hide stroke").click();
  await expect.poll(() => rendered(page, id)).toMatchObject({ opacity: 0.69, stroke: null });
  await page.getByLabel("Show stroke").click();
  await expect.poll(() => rendered(page, id)).toMatchObject({ opacity: 0.69, stroke: "rgba(255,255,255,1)" });
  await page.getByTitle("Add effect").click();
  await page.getByRole("button", { name: "Edit Drop shadow 1" }).click();
  await page.getByRole("dialog", { name: "Drop shadow 1 settings" }).getByLabel("Blur", { exact: true }).fill("0");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Edit Drop shadow 1" })).toContainText("0, 4 · 0 px");
  const width = page.getByRole("spinbutton", { name: "W", exact: true });
  await expect(width).toHaveValue("246.37");
  await width.focus();
  await width.press("Tab");
  const expected = { opacity: 0.69, blur: 0, shadow: true, offset: 4, width: 246.37, x: 100.25 };
  await expect.poll(() => rendered(page, id)).toMatchObject(expected);
  await width.evaluate(el => el.ownerDocument.activeElement?.blur());
  await page.keyboard.press("Control+z");
  await expect.poll(() => rendered(page, id)).toMatchObject({ blur: 12 });
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(() => rendered(page, id)).toMatchObject(expected);
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  await expect(width).toHaveValue("246.37");
  await expect(page.getByRole("button", { name: "Edit Drop shadow 1" })).toContainText("0, 4 · 0 px");
  await expect.poll(() => rendered(page, id)).toMatchObject(expected);
});

test("a live opacity drag creates one undo entry", async ({ page }) => {
  const id = await addVector(page);
  const slider = page.getByRole("slider", { name: "Layer Opacity" });
  await slider.scrollIntoViewIfNeeded();
  const track = await slider.locator("../..").boundingBox();
  await page.mouse.move(track.x + track.width - 6, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.55, track.y + track.height / 2, { steps: 12 });
  const halfway = (await rendered(page, id)).opacity;
  expect(halfway).toBeLessThan(0.7);
  await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2, { steps: 15 });
  await page.mouse.up();
  const end = (await rendered(page, id)).opacity;
  expect(end).toBeLessThan(halfway);
  await page.keyboard.press("Control+z");
  await expect.poll(() => rendered(page, id)).toMatchObject({ opacity: 1 });
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(() => rendered(page, id)).toMatchObject({ opacity: end });
});

for (const [width, height] of [[1180, 550], [1280, 720], [1366, 768]]) test(`stroke picker fits ${width}×${height} and restores focus`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await addVector(page);
  const trigger = page.getByTitle("Add stroke", { exact: true });
  await trigger.focus();
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "stroke color picker" });
  await expect(dialog.getByRole("button", { name: "Custom" })).toBeFocused();
  const bounds = await dialog.boundingBox();
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(height);
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Palette" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("selected vector shows a constant-size dimension label and centerline at both zoom extremes", async ({ page }) => {
  await addVector(page);
  for (const zoom of [0.4, 2.5]) {
    await page.evaluate(async zoom => (await import("/src/model/store.ts")).useEditorStore.getState().setZoom(zoom), zoom);
    await expect.poll(() => page.evaluate(async () => {
      const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
      const stage = getStudioStage();
      if (!stage) return null;
      const center = stage.findOne(".vector-centerline")?.findOne("Path");
      const label = stage.findOne(".vector-dimensions");
      return [center?.strokeScaleEnabled(), label?.findOne("Text")?.text(), Math.round(label?.getAbsoluteScale().x * 100),
        stage.findOne("Transformer")?.nodes().length];
    })).toEqual([false, "246.37 × 110", 100, 1]);
  }
});

test("toggling a page paint preserves its alpha and its picker returns keyboard focus", async ({ page }) => {
  await addVector(page);
  await page.evaluate(async () => {
    const store = (await import("/src/model/store.ts")).useEditorStore.getState();
    store.selectLayer(null);
    store.updateSlide({ background: { kind: "solid", color: "#ffffff", opacity: 0.35 } });
  });
  const trigger = page.getByTitle("Add page background style");
  await trigger.focus();
  await trigger.press("Enter");
  await expect(page.getByRole("dialog", { name: "Page background" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  const toggle = page.getByLabel("Toggle page background visibility");
  for (const visible of [false, true]) {
    await toggle.click();
    await expect.poll(() => page.evaluate(async () => {
      const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
      const node = getStudioStage().findOne(".page-background");
      return [node.visible(), node.findOne("Rect").fill()];
    })).toEqual([visible, "rgba(255, 255, 255, 0.35)"]);
  }
});
