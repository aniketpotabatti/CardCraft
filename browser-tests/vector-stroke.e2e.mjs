import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function setup(page, shape = "pen") {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  return page.evaluate(async shape => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ width: 500, height: 500, layers: [], backgroundVisible: false });
    state.addShape(shape, {
      x: 100, y: 150, width: 250, height: 100, fillVisible: false, stroke: "#172554", strokeWidth: 56,
      ...(shape === "pen" ? { points: [{ x: 0, y: 0.65 }, { x: 0.34, y: 0.2 }, { x: 0.7, y: 0.53 }, { x: 1, y: 0.3 }] } : {}),
    });
    return useEditorStore.getState().selectedLayerIds[0];
  }, shape);
}

function capture(page, id, preview = false) {
  return page.evaluate(async ({ id, preview }) => {
    const { captureArtwork } = await import("/src/export/selection.ts");
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const slide = activeSlide(useEditorStore.getState());
    const layer = slide.layers.find(item => item.id === id);
    const { canvas, bounds } = captureArtwork(slide, id, 1);
    return { data: canvas.toDataURL(), bounds, style: layer.strokeStyle, points: layer.points, shape: layer.shape,
      preview: preview ? useEditorStore.getState().brushPreview?.brush : undefined };
  }, { id, preview });
}

test("restyles the same path, preserves dynamic marks after reload, and previews brushes without changing the export", async ({ page }) => {
  const id = await setup(page);
  const style = page.getByLabel("Stroke style", { exact: true });
  await expect(style).toBeVisible();
  const initial = await capture(page, id);
  await style.selectOption("basic");
  await page.getByLabel("Cap", { exact: true }).selectOption("square");
  await page.getByLabel("Join", { exact: true }).selectOption("bevel");
  await page.getByLabel("Dash", { exact: true }).fill("40");
  await page.getByLabel("Gap", { exact: true }).fill("14");
  await page.getByLabel("Start endpoint").selectOption("dot");
  await page.getByLabel("End endpoint").selectOption("arrow");
  const dashed = await capture(page, id);
  expect(dashed.data).not.toEqual(initial.data);
  await page.getByRole("button", { name: "Taper end", exact: true }).click();
  await page.getByLabel("End width (%)").fill("12");
  const tapered = await capture(page, id);
  expect(tapered.bounds.width).toBeGreaterThan(250);
  expect(tapered.data).not.toEqual(dashed.data);
  await style.selectOption("dynamic");
  await expect(page.getByLabel("Stroke position")).toBeDisabled();
  await page.getByLabel("Frequency").fill("21");
  await page.getByLabel("Wiggle (%)").fill("60");
  await page.getByLabel("Smoothing (%)").fill("30");
  const dynamic = await capture(page, id);
  expect(dynamic.data).not.toEqual(tapered.data);
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  await expect(style).toHaveValue("dynamic");
  expect(await capture(page, id)).toEqual(dynamic);
  await style.selectOption("brush");
  const felt = await capture(page, id);
  const browse = page.getByRole("button", { name: /Browse brushes/ });
  await browse.click();
  const dry = page.getByRole("button", { name: "Dry ink" });
  await dry.hover();
  await expect.poll(async () => (await capture(page, id, true)).preview).toBe("dry");
  expect((await capture(page, id)).data).toBe(felt.data);
  await page.keyboard.press("Escape");
  await expect(browse).toBeFocused();
  await expect(dry).toHaveCount(0);
  await browse.click();
  await dry.click();
  const ink = await capture(page, id);
  expect(ink.style.brush).toBe("dry");
  expect(ink.data).not.toBe(felt.data);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await capture(page, id)).style.brush).toBe("felt");
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await capture(page, id)).style.brush).toBe("dry");
  await page.getByLabel("Reverse brush direction").check();
  const reversed = await capture(page, id);
  expect(reversed.data).not.toBe(ink.data);
  expect(reversed.points).toEqual(initial.points);
  expect(reversed.shape).toBe("pen");
  const width = page.getByRole("spinbutton", { name: "Stroke Width" });
  for (const weight of [12, 32, 56]) {
    await width.fill(String(weight));
    await width.press("Enter");
    const result = await capture(page, id);
    expect(result.bounds.width).toBeGreaterThan(250);
    if (weight === 56) expect(result.data).toEqual(reversed.data);
  }
  const downloaded = page.waitForEvent("download");
  await page.evaluate(async id => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const { exportArtwork } = await import("/src/export/selection.ts");
    await exportArtwork(activeSlide(useEditorStore.getState()), id, "Styled path",
      { id: "vector-test", format: "image/svg+xml", scale: 1, suffix: "" });
  }, id);
  const svg = await readFile(await (await downloaded).path(), "utf8");
  expect(svg).toContain('fill-rule="evenodd"');
  expect(svg).toContain(`viewBox="${Object.values(reversed.bounds).join(" ")}"`);
  await page.getByRole("button", { name: "Present design", exact: true }).click();
  await expect.poll(async () => (await capture(page, id)).data).toBe(reversed.data);
});

test("closed vector strokes clip to the inside and outside of the shape", async ({ page }) => {
  const id = await setup(page, "rect");
  await expect(page.getByLabel("Stroke position")).toBeVisible();
  const getPixel = (x, y) => page.evaluate(async ([x, y]) => {
    const { captureArtwork } = await import("/src/export/selection.ts");
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const { canvas } = captureArtwork(activeSlide(useEditorStore.getState()), undefined, 1);
    return canvas.getContext("2d").getImageData(x, y, 1, 1).data[3];
  }, [x, y]);
  await page.getByLabel("Stroke position").selectOption("inside");
  await expect.poll(() => getPixel(220, 130)).toBe(0);
  await expect.poll(() => getPixel(220, 170)).toBe(255);
  await page.getByLabel("Stroke position").selectOption("outside");
  await expect.poll(() => getPixel(220, 130)).toBe(255);
  await expect.poll(() => getPixel(220, 170)).toBe(0);
  await page.getByLabel("Join", { exact: true }).selectOption("miter");
  expect((await capture(page, id)).bounds.width).toBeGreaterThan(350);
  await page.getByLabel("Stroke style").selectOption("brush");
  await expect(page.getByLabel("Stroke position")).toHaveValue("center");
  await expect(page.getByLabel("Stroke position")).toBeDisabled();
});
