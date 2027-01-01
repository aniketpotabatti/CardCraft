import { expect, test } from "@playwright/test";

async function setup(page) {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await expect.poll(() => page.evaluate(async () => Boolean((await import("/src/editor/canvas/stage-ref.ts")).getStudioStage()))).toBe(true);
  return page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ width: 400, height: 400, backgroundVisible: false, layers: [] });
    state.addShape("rect", { x: 50, y: 50, width: 240, height: 160 });
    const id = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(id, { fill: "#ff0000", cornerRadius: 0 });
    return id;
  });
}

function pixel(page, x, y) {
  return page.evaluate(async ([x, y]) => {
    const { captureArtwork } = await import("/src/export/selection.ts");
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    return [...captureArtwork(activeSlide(useEditorStore.getState()), undefined, 1).canvas.getContext("2d").getImageData(x, y, 1, 1).data];
  }, [x, y]);
}

test("fill and stroke reuse the picker and preserve paint through edits, undo and reload", async ({ page }) => {
  const id = await setup(page);
  await expect.poll(() => pixel(page, 150, 110)).toEqual([255, 0, 0, 255]);
  await page.getByRole("button", { name: "Add fill", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "fill color picker" });
  await picker.getByLabel("Color format").selectOption("RGB");
  await picker.getByLabel("RGB color").fill("0, 0, 255");
  await picker.getByLabel("RGB color").press("Enter");
  await picker.getByLabel("Opacity percent").fill("50");
  for (const format of ["HEX", "HSL", "HSB", "CSS", "RGB"]) {
    await picker.getByLabel("Color format").selectOption(format);
    await expect(picker.getByLabel("Opacity percent")).toHaveValue("50");
  }
  const color = await pixel(page, 150, 110);
  expect(color.map((channel, index) => Math.abs(channel - [127, 0, 128, 255][index]))).toEqual([0, 0, 0, 0]);
  await picker.getByRole("button", { name: "Palette", exact: true }).click();
  await picker.getByLabel("Palette source").selectOption("project");
  await picker.getByLabel("Project color name").fill("Bright blue");
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  await picker.getByPlaceholder("Search palette colors…").fill("Bright");
  await expect(picker.getByRole("button", { name: "Bright blue" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Move fill paint 2 earlier" }).click();
  await expect.poll(() => pixel(page, 150, 110)).toEqual([255, 0, 0, 255]);
  await page.keyboard.press("Control+z");
  await expect.poll(() => pixel(page, 150, 110)).toEqual(color);
  await page.getByRole("button", { name: "Hide fill paint 2" }).click();
  await expect.poll(() => pixel(page, 150, 110)).toEqual([255, 0, 0, 255]);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Remove fill paint 2" }).click();
  await expect.poll(() => pixel(page, 150, 110)).toEqual([255, 0, 0, 255]);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Add stroke", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "stroke color picker" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  await expect(page.getByRole("button", { name: "Edit fill paint 2" })).toContainText("#0000FF · 50%");
});

test("gradient geometries render through the export canvas for both paint types", async ({ page }) => {
  const id = await setup(page);
  await page.getByRole("button", { name: "Edit fill paint 1" }).click();
  const picker = page.getByRole("dialog", { name: "fill color picker" });
  await picker.getByLabel("Paint type").selectOption("gradient");
  await picker.getByRole("button", { name: "Add stop" }).click();
  await expect(picker.getByRole("group", { name: "Stop 3", exact: true })).toBeVisible();
  await picker.getByLabel("Stop 2 color").fill("#0000ff");
  await picker.getByRole("button", { name: "Reverse stops" }).click();
  const samples = [];
  for (const type of ["linear", "radial", "angular", "diamond"]) {
    await picker.getByLabel("Gradient geometry").selectOption(type);
    samples.push((await pixel(page, 100, 90)).join());
  }
  expect(new Set(samples).size).toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(async () => Boolean((await import("/src/editor/canvas/stage-ref.ts")).getStudioStage().findOne(".gradient-center")))).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add stroke", exact: true }).click();
  const stroke = page.getByRole("dialog", { name: "stroke color picker" });
  await stroke.getByLabel("Paint type").selectOption("gradient");
  await stroke.getByLabel("Gradient geometry").selectOption("radial");
  await page.evaluate(async () => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    const stage = getStudioStage();
    const center = stage.findOne(".gradient-center");
    center.position({ x: 60, y: 40 });
    center.fire("dragend");
  });
  await expect.poll(() => page.evaluate(async id => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const layer = activeSlide(useEditorStore.getState()).layers.find(item => item.id === id);
    return [layer.strokes[0].gradient.type, layer.strokes[0].gradient.x, layer.fills[0].gradient.x];
  }, id)).toEqual(["radial", 0.25, 0.5]);
});

test("image adjustments, linked patterns, and video posters render as paints", async ({ page }) => {
  const id = await setup(page);
  await page.evaluate(() => {
    const createElement = document.createElement.bind(document);
    window.paintVideos = [];
    document.createElement = (tag, ...args) => {
      const element = createElement(tag, ...args);
      if (tag === "video") window.paintVideos.push(element);
      return element;
    };
  });
  await page.getByRole("button", { name: "Edit fill paint 1" }).click();
  const picker = page.getByRole("dialog", { name: "fill color picker" });
  await picker.getByLabel("Paint type").selectOption("image");
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#404040";
    ctx.fillRect(0, 0, 8, 8);
    useEditorStore.getState().registerAsset("paint-test", { name: "Gray tile", width: 8, height: 8, url: canvas.toDataURL() });
  });
  await picker.getByLabel("Project image").selectOption("paint-test");
  await expect.poll(() => pixel(page, 100, 100)).toEqual([64, 64, 64, 255]);
  await picker.getByText("Image adjustments", { exact: true }).click();
  await picker.getByLabel("Exposure", { exact: true }).fill("100");
  await expect.poll(() => pixel(page, 100, 100)).toEqual([128, 128, 128, 255]);
  await picker.getByRole("button", { name: "Reset adjustments" }).click();
  await expect.poll(() => pixel(page, 100, 100)).toEqual([64, 64, 64, 255]);
  const source = await page.evaluate(async id => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.addShape("rect", { x: 320, y: 50, width: 20, height: 20 });
    const source = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(source, { name: "Tile source", fill: "#00ff00", cornerRadius: 0 });
    state.selectLayer(id);
    return source;
  }, id);
  if (!await picker.isVisible()) await page.getByRole("button", { name: "Edit fill paint 1" }).click();
  await picker.getByLabel("Paint type").selectOption("pattern");
  await picker.getByLabel("Source shape").selectOption(source);
  await expect.poll(() => pixel(page, 100, 100)).toEqual([0, 255, 0, 255]);
  await page.evaluate(async source => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(source, { fill: "#0000ff" }), source);
  await expect.poll(() => pixel(page, 100, 100)).toEqual([0, 0, 255, 255]);
  await picker.getByLabel("Paint type").selectOption("video");
  await picker.getByLabel("Upload video").setInputFiles("browser-tests/fixtures/motion.webm");
  await expect.poll(async () => (await pixel(page, 100, 100))[3]).toBe(255);
  const poster = await pixel(page, 100, 100);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Present design", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.paintVideos.some(video => !video.paused && video.currentTime > 0))).toBe(true);
  await expect.poll(() => pixel(page, 100, 100)).toEqual(poster);
});

test("mixed selection replaces only the chosen color on editable layers", async ({ page }) => {
  const first = await setup(page);
  const second = await page.evaluate(async first => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateLayer(first, { fillOpacity: 0.4, stroke: "#00ff00", strokeOpacity: 0.7, strokeWidth: 4 });
    state.addShape("rect", { x: 310, y: 60, width: 50, height: 50 });
    const second = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(second, { fill: "#ff0000", fillOpacity: 0.8 });
    state.selectLayers([first, second]);
    return second;
  }, first);
  await page.getByLabel("Replace #ff0000 in selection").fill("#0000ff");
  await expect.poll(() => page.evaluate(async ([first, second]) => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const slide = activeSlide(useEditorStore.getState());
    return [first, second].map(id => {
      const layer = slide.layers.find(item => item.id === id);
      return [...layer.fills, ...layer.strokes].map(({ color, opacity }) => [color, opacity]);
    });
  }, [first, second])).toEqual([[["#0000ff", 0.4], ["#00ff00", 0.7]], [["#0000ff", 0.8]]]);
});
