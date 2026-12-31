import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("frame settings stay local and selected exports preserve clipped artwork", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  const [frame, child, sibling] = await page.evaluate(async () => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const store = useEditorStore.getState();
    store.updateSlide({ width: 900, height: 1000, layers: [] });
    store.addFrame(40, 40, 129, 167);
    store.addShape("rect", { x: 70, y: 70, width: 50, height: 60 });
    const [frame, child] = activeSlide(useEditorStore.getState()).layers;
    store.updateLayer(frame.id, { fill: "#ffffff", fillOpacity: 0, stroke: undefined });
    store.updateLayer(child.id, { fill: "#cc2200", constraints: { horizontal: "right", vertical: "top" } });
    store.addFrame(650, 40, 150, 170);
    const sibling = useEditorStore.getState().selectedLayerIds[0];
    store.selectLayer(frame.id);
    return [frame.id, child.id, sibling];
  });
  const select = id => page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  await page.getByText("Frame size presets", { exact: true }).click();
  await page.getByLabel("Search frame sizes").fill("402");
  await page.getByRole("button", { name: "Mobile · 402 × 874" }).click();
  await expect.poll(() => page.evaluate(async ids => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const layers = activeSlide(useEditorStore.getState()).layers;
    return ids.map(id => { const layer = layers.find(item => item.id === id); return [layer.x, layer.width, layer.height]; });
  }, [frame, child, sibling])).toEqual([[40,402,874], [343,50,60], [650,150,170]]);
  await page.evaluate(async child => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(child, { x: 420, stroke: "#111111", strokeWidth: 10, shadowEnabled: true, shadow: 0, shadowOffsetX: 15 }), child);
  await page.getByRole("switch", { name: "Clip content" }).click();
  await page.getByRole("button", { name: "Add guide" }).click();
  const guideCount = () => page.evaluate(async () => (await import("/src/editor/canvas/stage-ref.ts")).getStudioStage().find(".layout-guide").length);
  await expect.poll(guideCount).toBe(1);
  await page.getByRole("switch", { name: "Show guide" }).click();
  await expect.poll(guideCount).toBe(0);
  await page.getByRole("switch", { name: "Show guide" }).click();
  await expect.poll(guideCount).toBe(1);
  await select(sibling);
  await page.getByRole("button", { name: "Add guide" }).click();
  await page.getByLabel("Guide type").selectOption("columns");
  await page.getByLabel("Count", { exact: true }).fill("3");
  await page.getByLabel("Margin", { exact: true }).fill("12");
  await page.getByLabel("Gutter", { exact: true }).fill("6");
  await expect.poll(guideCount).toBe(2);
  await page.evaluate(async sibling => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(sibling, { x: 660 }), sibling);
  await expect.poll(() => page.evaluate(async () => {
    const stage = (await import("/src/editor/canvas/stage-ref.ts")).getStudioStage();
    const guide = stage.find(".layout-guide")[1];
    return [guide.x(), guide.getChildren().length, guide.getChildren()[0].x()];
  })).toEqual([660, 3, 12]);
  await select(frame);
  const dimensions = () => page.evaluate(async frame => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const { captureArtwork } = await import("/src/export/selection.ts");
    const { canvas } = captureArtwork(activeSlide(useEditorStore.getState()), frame, 1);
    return [canvas.width, canvas.height, ...canvas.getContext("2d").getImageData(0, 0, 1, 1).data];
  }, frame);
  const cleanView = enabled => page.evaluate(async enabled => {
    (await import("/src/model/store.ts")).useEditorStore.getState().setCleanView(enabled);
  }, enabled);
  await cleanView(true);
  await expect.poll(guideCount).toBe(0);
  await expect.poll(dimensions).toEqual([402,874,0,0,0,0]);
  await cleanView(false);
  await expect.poll(guideCount).toBe(2);
  await expect.poll(dimensions).toEqual([402,874,0,0,0,0]);
  await page.getByRole("switch", { name: "Clip content" }).click();
  expect((await dimensions())[0]).toBeGreaterThan(402);
  await page.getByRole("switch", { name: "Clip content" }).click();
  await expect(page.getByRole("img", { name: "Frame 1 export preview" })).toBeVisible();
  const addPreset = page.getByRole("button", { name: "Add Export Preset" });
  for (let i = 0; i < 3; i++) await addPreset.click();
  const exportButtons = page.getByRole("button", { name: "Export Frame 1", exact: true });
  const download = async index => {
    const pending = page.waitForEvent("download");
    await exportButtons.nth(index).click();
    const result = await pending;
    return { filename: result.suggestedFilename(), bytes: await readFile(await result.path()) };
  };
  for (const scale of [1, 2, 3]) {
    const { filename, bytes } = await download(scale - 1);
    expect(filename).toBe(`frame-1-${scale}x.png`);
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([402 * scale, 874 * scale]);
  }
  const format = page.getByLabel("Export format").first();
  await format.selectOption("image/jpeg");
  await expect(page.getByLabel("Export background")).toHaveValue("#ffffff");
  await page.getByLabel("Export background").fill("#204060");
  const jpeg = (await download(0)).bytes;
  expect(jpeg.subarray(0, 3)).toEqual(Buffer.from([255,216,255]));
  const matte = await page.evaluate(async data => {
    const image = new Image();
    image.src = "data:image/jpeg;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }, jpeg.toString("base64"));
  for (const [index, channel] of [32, 64, 96, 255].entries()) expect(Math.abs(matte[index] - channel)).toBeLessThan(4);
  await format.selectOption("image/svg+xml");
  const svg = (await download(0)).bytes.toString();
  expect(svg).toContain('viewBox="40 40 402 874"');
  expect(svg).toContain("<clipPath");
  expect(svg).toContain('fill="#cc2200"');
  await format.selectOption("application/pdf");
  expect((await download(0)).bytes.toString("latin1")).toContain("/MediaBox [0 0 301.5 655.5]");
  await select(sibling);
  await expect(page.getByLabel("Export scale")).toHaveCount(0);
  await select(null);
  await addPreset.click();
  await expect(page.getByRole("button", { name: "Export Page 1" })).toBeVisible();
});


test("vector export preview and download use the thick stroke and shadow bounds", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.addShape("line", { x: 200, y: 200, width: 90, height: 60 });
    state.updateLayer(useEditorStore.getState().selectedLayerIds[0], {
      name: "Accent", stroke: "#ff0000", strokeWidth: 56, shadowEnabled: true,
      shadow: 0, shadowOffsetX: 50, shadowOffsetY: 20, shadowOpacity: 1,
    });
  });
  const preview = page.getByRole("img", { name: "Accent export preview" });
  await expect(preview).toBeVisible();
  const previewData = await preview.getAttribute("src");
  await page.getByRole("button", { name: "Add Export Preset" }).click();
  const download = async () => {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Accent", exact: true }).click();
    return readFile(await (await pending).path());
  };
  const png = await download();
  expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(196);
  expect(png.toString("base64")).toBe(previewData.split(",")[1]);
  await page.getByLabel("Export format").selectOption("image/svg+xml");
  const svg = (await download()).toString();
  expect(svg).toContain("<path");
  expect(svg).toContain('stroke-width="56"');
  const reopened = await page.evaluate(async svg => {
    const image = new Image();
    image.src = "data:image/svg+xml," + encodeURIComponent(svg);
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, svg);
  expect(reopened).toEqual([png.readUInt32BE(16), png.readUInt32BE(20)]);
});
