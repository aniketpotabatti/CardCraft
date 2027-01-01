import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";

async function openEditor(page) {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
}
async function command(page, name) {
  await page.getByRole("button", { name: /Command palette/ }).click();
  await page.getByRole("textbox", { name: "Search commands" }).fill(name);
  await page.getByRole("button", { name: new RegExp(name, "i") }).click();
}

test("group geometry, vector booleans and shape masks update the design", async ({ page }) => {
  await openEditor(page);
  const outcome = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    const current = () => activeSlide(useEditorStore.getState());
    state.updateSlide({ layers: [] });
    const add = (shape, x, y) => {
      state.addShape(shape, { x, y, width: 100, height: 100 });
      return useEditorStore.getState().selectedLayerIds[0];
    };
    const first = add("rect", 10, 10), second = add("rect", 60, 10);
    state.groupLayers([first, second]);
    const group = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(group, { width: 300, rotation: 90 });
    const transformed = current().layers.find(layer => layer.id === second);
    state.ungroupLayers([group]);
    const mask = add("ellipse", 300, 200), top = add("rect", 339, 216);
    state.selectLayers([mask, top]);
    return { transformed, mask, top };
  });
  expect(outcome.transformed.width).toBeCloseTo(200);
  expect(outcome.transformed.x).toBeCloseTo(10);
  expect(outcome.transformed.y).toBeCloseTo(110);
  expect(outcome.transformed.rotation).toBe(90);
  await page.getByRole("button", { name: "Use bottom shape as mask" }).click();
  await expect(page.getByRole("button", { name: "Release mask" })).toBeVisible();
  await page.getByRole("button", { name: "Release mask" }).click();
  await page.evaluate(async ({ mask, top }) => {
    const { useEditorStore } = await import("/src/model/store.ts");
    useEditorStore.getState().selectLayers([mask, top]);
  }, outcome);
  await page.getByRole("button", { name: "Intersect shapes" }).click();
  const compound = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    return activeSlide(state).layers.find(layer => layer.id === state.selectedLayerIds[0])?.compoundPath;
  });
  expect(compound?.[0]?.[0]?.length).toBeGreaterThan(4);
});

test("assign page sections, replace literal text and batch rename selected layers", async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press("Escape");
  await page.getByLabel("Page section").fill("Launch");
  await page.getByLabel("Page section").press("Enter");
  await expect(page.getByRole("heading", { name: "Launch", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Switch page" }).click();
  await expect(page.getByRole("menu")).toContainText("Launch");
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    useEditorStore.getState().addText("Plan (A) costs $5. Plan (A) is live.");
  });
  await command(page, "Find and replace text");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("(A)");
  await page.getByRole("textbox", { name: "Replace with" }).fill("$&");
  await expect(page.getByRole("dialog", { name: "Find and replace text" })).toContainText("2 matches");
  await page.getByRole("button", { name: "Replace matches" }).click();
  await expect(page.getByRole("button", { name: "Plan $& costs $5. Plan $& is live.", exact: true })).toBeVisible();
  await command(page, "Rename selected layers");
  await page.getByRole("textbox", { name: "Name prefix" }).fill("Launch copy");
  await page.getByRole("button", { name: "Rename layers", exact: true }).click();
  await expect(page.getByRole("button", { name: "Launch copy 01", exact: true })).toBeVisible();
});

test("publish component updates without replacing text overrides and switch variants", async ({ page }) => {
  await openEditor(page);
  const result = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const get = () => useEditorStore.getState();
    const slide = () => activeSlide(get());
    get().updateSlide({ layers: [] });
    get().addText("Original");
    const textId = get().selectedLayerIds[0];
    get().addShape("rect", { x: 20, y: 20, width: 80, height: 90, fill: "#123456" });
    const shapeId = get().selectedLayerIds[0];
    get().groupLayers([textId, shapeId]);
    const source = get().selectedLayerIds[0];
    get().publishComponent(source, "Header");
    const component = get().project.components[0];
    const variant = component.variants[0].id;
    get().insertLinkedComponent(component.id, variant);
    const linked = get().selectedLayerIds[0];
    const linkedText = slide().layers.find(layer => layer.parentId === linked && layer.type === "text").id;
    get().updateLayer(linkedText, { text: "Local copy" });
    get().updateLayer(textId, { text: "New source copy" });
    get().updateLayer(shapeId, { fill: "#aa3344" });
    get().publishComponent(source);
    const updated = slide().layers.find(layer => layer.parentId === linked && layer.type === "shape").fill;
    get().updateLayer(shapeId, { fill: "#006677" });
    get().publishComponent(source, undefined, "Alternate");
    const alternate = get().project.components[0].variants.at(-1).id;
    get().switchComponentVariant(linked, alternate);
    return { updated, copy: slide().layers.find(layer => layer.id === linkedText).text,
      variantFill: slide().layers.find(layer => layer.parentId === linked && layer.type === "shape").fill };
  });
  expect(result).toEqual({ updated: "#aa3344", copy: "Local copy", variantFill: "#006677" });
});

test("export clipping warnings can be dismissed, restored and followed to their layer", async ({ page }) => {
  await openEditor(page);
  const id = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.addText("Cropped headline");
    const id = useEditorStore.getState().selectedLayerIds[0];
    editor.updateLayer(id, { x: -120, slotId: null });
    return id;
  });
  await command(page, "Batch export profiles");
  const issue = page.getByRole("listitem").filter({ hasText: "Text may be clipped" }).first();
  await issue.getByRole("button", { name: "Allow this crop" }).click();
  await page.getByRole("button", { name: "Reset allowed crops" }).click();
  await issue.getByRole("button", { name: "Go to layer" }).click();
  await expect(page.getByRole("dialog", { name: "Batch export profiles" })).toHaveCount(0);
  expect(await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds)).toEqual([id]);
});

test("bind design variables and generate format and CSV copies from the command palette", async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press("Escape");
  await command(page, "Design variables");
  await page.getByLabel("Variable name").fill("Ink");
  await page.getByLabel("Default value").fill("#aabbcc");
  await page.getByLabel("Alternate value").fill("#112233");
  await page.getByRole("button", { name: "Save variable" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByLabel("Page fill variable").selectOption({ label: "Ink" });
  await command(page, "Design variables");
  await page.getByLabel("Project variable mode").selectOption("alternate");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    if (activeSlide(useEditorStore.getState()).background.color !== "#112233") throw new Error("Variable did not update");
    useEditorStore.getState().addText("Hello {{Name}}");
  });
  await command(page, "Resize into formats");
  await page.getByRole("button", { name: "Preview pages" }).click();
  await expect(page.getByText("3 pages ready")).toBeVisible();
  await page.getByRole("button", { name: "Add 3 pages" }).click();
  await expect(page.getByText("Page 2 of 4", { exact: true })).toBeVisible();
  await command(page, "Generate pages from CSV");
  await page.getByLabel("CSV data").fill('Name,Color\n"Ada, Jr.",red\n,blue\nMaya,green');
  await page.getByRole("button", { name: "Preview pages" }).click();
  await expect(page.getByRole("alert")).toContainText("Row 3: Missing value for Name");
  await page.getByRole("button", { name: "Add 2 pages" }).click();
  await expect(page.getByText("Page 5 of 6", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    useEditorStore.getState().addText("Revision after approval");
  });
  await expect(page.getByText("Changed since approval", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hello Ada, Jr.", exact: true })).toBeVisible();
  await command(page, "Batch export profiles");
  await page.getByLabel("Profile name").fill("Social export");
  await page.getByLabel("Output filename").fill("launch-social");
  await page.getByText("Publishing copy", { exact: true }).click();
  await page.getByRole("combobox", { name: "Page", exact: true }).selectOption({ label: "Page 1" });
  await page.getByLabel("Alt text", { exact: true }).fill("Launch announcement");
  await page.getByLabel("All pages", { exact: true }).uncheck();
  await page.getByRole("dialog", { name: "Batch export profiles" }).getByLabel("Page 1", { exact: true }).check();
  await page.getByRole("button", { name: "Save profile" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export ZIP" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("launch-social.zip");
  const archive = unzipSync(await readFile(await file.path()));
  const manifest = JSON.parse(strFromU8(archive["publishing.json"]));
  expect(manifest).toHaveLength(1);
  expect(manifest[0].altText).toBe("Launch announcement");
  expect(archive[manifest[0].files[0]]).toBeDefined();
});

test("load an uploaded font and relink a missing image across multiple pages", async ({ page }) => {
  await openEditor(page);
  await command(page, "Upload and manage project fonts");
  await page.getByLabel("Font family name").fill("Test Studio Font");
  await page.getByLabel("Font file").setInputFiles("node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2");
  await page.getByRole("button", { name: "Upload font" }).click();
  await expect(page.getByText("Test Studio Font · Available", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [] });
    state.addText("A title requiring several rows");
    const layerId = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(layerId, { y: 1270, width: 180, fontFamily: "Test Studio Font" });
    state.placeImage("missing-original");
    state.duplicateActiveSlide();
  });
  await page.getByRole("button", { name: "Review", exact: true }).first().click();
  await expect(page.getByText("Text may be clipped", { exact: true })).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Relink image" }).first().click();
  await (await chooser).setFiles({ name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOhkAAAAASUVORK5CYII=", "base64") });
  await expect(page.getByText("Image asset unavailable", { exact: true })).toHaveCount(0);
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    return useEditorStore.getState().project.slides.map(page => page.layers.find(layer => layer.type === "image").assetId);
  });
  expect(ids[0]).not.toBe("missing-original");
  expect(ids[0]).toBe(ids[1]);
});

test("uses a configured animation on presentation links and honors reduced motion", async ({ page }) => {
  await openEditor(page);
  const source = await page.evaluate(async () => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    const pageId = state.selectedSlideId;
    state.addSlide();
    const destination = useEditorStore.getState().selectedSlideId;
    state.selectSlide(pageId);
    state.updateSlide({ layers: [] });
    state.addShape("rect", { x: 200, y: 200, width: 220, height: 220, fill: "#ff0000" });
    const layer = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(layer, { prototypeTargetSlideId: destination, prototypeTransition: { type: "fade", duration: 310, easing: "linear" } });
    window.recordedAnimations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      window.recordedAnimations.push(options);
      return animate.call(this, frames, options);
    };
    return { layer, destination, size: activeSlide(useEditorStore.getState()).width };
  });
  await page.getByRole("button", { name: "Present design" }).click();
  const canvas = page.locator(".konvajs-content");
  await expect(canvas).toBeVisible();
  const clickSource = async () => {
    const box = await canvas.boundingBox();
    const offset = 290 * (box.width / source.size);
    await page.mouse.click(box.x + offset, box.y + offset);
  };
  await clickSource();
  await expect.poll(() => page.evaluate(() => window.recordedAnimations)).toContainEqual({ duration: 310, easing: "linear" });
  await page.getByRole("button", { name: "Previous page" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await clickSource();
  await expect(page.getByLabel("Presentation page position")).toHaveText("2 of 2");
  expect((await page.evaluate(() => window.recordedAnimations)).filter(options => options.duration === 310)).toHaveLength(1);
});

test("compare added and removed pages without substituting another page", async ({ page }) => {
  await openEditor(page);
  await command(page, "Open version history");
  await page.getByPlaceholder("e.g. Before layout change").fill("Before launch");
  await page.getByRole("button", { name: "Save snapshot" }).click();
  await expect(page.getByText("Before launch", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    const original = state.selectedSlideId;
    state.addSlide();
    state.updateSlide({ name: "Launch page" });
    state.deleteSlide(original);
  });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByText("Page removed", { exact: true })).toBeVisible();
  await page.getByLabel("Compare page").selectOption({ label: "Launch page" });
  await expect(page.getByText("Page added after snapshot")).toBeVisible();
});

test("publish distinct review links with server-enforced comment access", async ({ page, context }) => {
  test.skip(!process.env.CARDCRAFT_REVIEW_PUBLISH_KEY, "Start the test server with a review publishing key.");
  await openEditor(page);
  await command(page, "Publish a review");
  await page.getByLabel("Review publishing key").fill(process.env.CARDCRAFT_REVIEW_PUBLISH_KEY);
  await page.getByRole("button", { name: "Publish snapshot" }).click();
  const view = await page.getByLabel("View link").inputValue();
  const comment = await page.getByLabel("Comment link").inputValue();
  const reviewer = await context.newPage();
  await reviewer.goto(view);
  await expect(reviewer.getByText("View only", { exact: true })).toBeVisible();
  await expect(reviewer.getByRole("button", { name: "Post comment" })).toHaveCount(0);
  await reviewer.goto(comment);
  await reviewer.getByLabel("Comment", { exact: true }).fill("Update the cover title.");
  await reviewer.getByRole("button", { name: "Post comment" }).click();
  await expect(reviewer.getByText("Update the cover title.", { exact: true })).toBeVisible();
});
