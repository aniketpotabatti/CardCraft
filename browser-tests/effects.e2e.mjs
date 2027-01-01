import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

async function setup(page) {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  return page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.updateSlide({ width: 400, height: 300, layers: [], autoLayout: undefined,
      background: { kind: "solid", color: "#ffffff" }, watermark: { enabled: false, position: "bl", size: 1, opacity: 1, tone: "auto" } });
    editor.addShape("rect", { x: 140, y: 30, width: 150, height: 240, fill: "#141414" });
    const mark = useEditorStore.getState().selectedLayerIds[0];
    editor.addFrame(100, 75, 200, 145);
    const frame = useEditorStore.getState().selectedLayerIds[0];
    editor.updateLayer(frame, { fill: "#00aaff", fillOpacity: 0.28, stroke: undefined, cornerRadius: 8, clipContent: true });
    editor.addShape("rect", { x: 236, y: 129, width: 52, height: 55, fill: "#ff8030", opacity: 0.7, blendMode: "multiply" });
    const child = useEditorStore.getState().selectedLayerIds[0];
    editor.updateLayer(child, { x: 265 });
    editor.selectLayer(frame);
    return { frame, mark, child };
  });
}

async function add(page, type) {
  await page.getByLabel("Effect type", { exact: true }).selectOption(type);
  await page.getByRole("button", { name: "Add effect", exact: true }).click();
}

function pixels(page, coords) {
  return page.evaluate(async coords => {
    const { captureArtwork } = await import("/src/export/selection.ts");
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const source = captureArtwork(activeSlide(useEditorStore.getState()), undefined, 1).canvas.getContext("2d");
    return coords.map(([x, y]) => [...source.getImageData(x, y, 1, 1).data]);
  }, coords);
}

function edit(page, label) {
  return page.getByRole("button", { name: `Edit ${label}`, exact: true }).click().then(() =>
    page.getByRole("dialog", { name: `${label} settings`, exact: true }));
}

test("legacy, independent shadows, layer blur and frame compositing render on a clipped frame", async ({ page }) => {
  const { frame, mark } = await setup(page);
  const samples = [[103, 130], [36, 125], [295, 155], [305, 155], [134, 75], [170, 72], [267, 75], [185, 200]];
  await expect(page.getByLabel("Group blending")).toBeVisible();
  const baseline = await pixels(page, samples);
  await page.getByLabel("Group blending").selectOption("isolated");
  const isolated = await pixels(page, samples);
  expect(isolated[2]).not.toEqual(baseline[2]);
  expect(isolated[3]).toEqual(baseline[3]);
  await page.getByLabel("Group blending").selectOption("pass-through");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(id, {
    shadowEnabled: true, shadow: 8, shadowOffsetX: 5, shadowOffsetY: 5,
  }), frame);
  const legacy = await pixels(page, samples);
  await expect(page.getByRole("button", { name: "Edit Drop shadow 1", exact: true })).toBeVisible();
  await add(page, "drop-shadow");
  await page.getByRole("button", { name: "Hide Drop shadow 2" }).click();
  expect(await pixels(page, samples)).toEqual(legacy);
  await page.getByRole("button", { name: "Show Drop shadow 2" }).click();
  const settings = await edit(page, "Drop shadow 2");
  await settings.getByLabel("Offset X", { exact: true }).fill("-70");
  await settings.getByLabel("Spread", { exact: true }).fill("12");
  await settings.getByLabel("Blur", { exact: true }).fill("0");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Edit Drop shadow 1", exact: true })).toContainText("5, 5 · 8 px");
  const drops = await pixels(page, samples);
  expect(drops[1]).not.toEqual(legacy[1]);
  await add(page, "inner-shadow");
  const innerSettings = await edit(page, "Inner shadow 1");
  await innerSettings.getByLabel("Offset X", { exact: true }).fill("20");
  await innerSettings.getByLabel("Opacity (%)", { exact: true }).fill("80");
  await page.keyboard.press("Escape");
  const inner = await pixels(page, samples);
  expect(inner[0]).not.toEqual(drops[0]);
  await add(page, "layer-blur");
  const uniform = await pixels(page, samples);
  expect(uniform).not.toEqual(inner);
  const blur = await edit(page, "Layer blur 1");
  await blur.getByLabel("Blur mode").selectOption("progressive");
  await blur.getByLabel("Direction", { exact: true }).fill("35");
  await page.keyboard.press("Escape");
  expect(await pixels(page, samples)).not.toEqual(uniform);
  await page.getByRole("button", { name: "Remove Layer blur 1" }).click();
  expect(await pixels(page, samples)).toEqual(inner);
  await page.evaluate(async id => {
    const { newEffect } = await import("/src/model/effects.ts");
    const { useEditorStore } = await import("/src/model/store.ts");
    useEditorStore.getState().updateLayer(id, { effects: [
      { ...newEffect("drop-shadow"), x: -18, y: 0, blur: 0, opacity: 1, color: "#ff0000" },
    ] });
  }, mark);
  const [art, shadow] = await pixels(page, [[200, 60], [130, 60]]);
  expect(art).toEqual([20, 20, 20, 255]);
  expect(shadow).toEqual([255, 0, 0, 255]);
});

test("backdrop, glass, grain and shaders follow artwork and persist in presentation and export", async ({ page }) => {
  const { frame, mark } = await setup(page);
  const samples = [[125, 110], [136, 126], [144, 135], [166, 140], [190, 105], [210, 155], [275, 150], [297, 86]];
  const baseline = await pixels(page, samples);
  await add(page, "background-blur");
  const uniform = await pixels(page, samples);
  expect(uniform).not.toEqual(baseline);
  const blur = await edit(page, "Background blur 1");
  await blur.getByLabel("Blur mode").selectOption("progressive");
  await blur.getByLabel("End blur", { exact: true }).fill("36");
  await page.keyboard.press("Escape");
  expect(await pixels(page, samples)).not.toEqual(uniform);
  await add(page, "glass");
  const glass = await edit(page, "Glass 1");
  for (const [label, value] of [["Light angle", "22"], ["Light intensity", "78"], ["Refraction", "65"], ["Depth", "38"], ["Dispersion", "35"], ["Frost", "10"], ["Splay", "58"]])
    await glass.getByLabel(label, { exact: true }).fill(value);
  await page.keyboard.press("Escape");
  const beforeMove = await pixels(page, samples);
  await page.evaluate(async mark => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(mark, { x: 196 }), mark);
  const afterMove = await pixels(page, samples);
  expect(afterMove).not.toEqual(beforeMove);
  await page.getByRole("button", { name: "Hide Glass 1" }).click();
  expect(await pixels(page, samples)).not.toEqual(afterMove);
  await page.getByRole("button", { name: "Show Glass 1" }).click();
  await add(page, "noise");
  const noise = await edit(page, "Noise 1");
  await noise.getByLabel("Density (%)", { exact: true }).fill("100");
  const styles = [];
  for (const mode of ["mono", "duo", "multi"]) {
    await noise.getByLabel("Noise mode").selectOption(mode);
    styles.push(JSON.stringify(await pixels(page, samples)));
  }
  expect(new Set(styles).size).toBe(3);
  await page.keyboard.press("Escape");
  const noShader = await pixels(page, samples);
  await add(page, "shader");
  const shader = await edit(page, "Shader 1");
  await shader.getByLabel("Search shaders").fill("half");
  await shader.getByRole("button", { name: "Halftone", exact: true }).click();
  await page.keyboard.press("Escape");
  expect(await pixels(page, samples)).not.toEqual(noShader);
  await page.getByRole("button", { name: "Edit fill paint 1" }).click();
  const fill = page.getByRole("dialog", { name: "fill color picker" });
  await fill.getByLabel("Paint type").selectOption("shader");
  await fill.getByLabel("Search shaders").fill("glow");
  await fill.getByRole("button", { name: "Radial glow", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const expected = await pixels(page, samples);
  const download = page.waitForEvent("download");
  await page.evaluate(async () => {
    const { exportArtwork } = await import("/src/export/selection.ts");
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    await exportArtwork(activeSlide(useEditorStore.getState()), undefined, "Effects comparison", {
      id: "effects-test", format: "image/png", scale: 1, suffix: "",
    });
  });
  const base64 = (await readFile(await (await download).path())).toString("base64");
  const exported = await page.evaluate(async ({ base64, samples }) => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return samples.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
  }, { base64, samples });
  expect(exported).toEqual(expected);
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.reload();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), frame);
  await expect(page.getByRole("button", { name: "Edit Shader 1" })).toContainText("Halftone");
  expect(await pixels(page, samples)).toEqual(expected);
  await page.getByRole("button", { name: "Present design", exact: true }).click();
  await expect.poll(() => pixels(page, samples)).toEqual(expected);
});
