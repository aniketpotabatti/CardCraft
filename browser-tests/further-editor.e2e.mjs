import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";

test("canvas supports keyboard selection, zoom, overlap selection and measured spacing", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Page 1", exact: true }).and(page.locator('[aria-roledescription="sortable"]')).click();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ width: 460, height: 300, layers: [] });
    state.addShape("rect", { name: "Left", x: 50, y: 60, width: 60, height: 60 });
    state.addShape("rect", { name: "Middle", x: 150, y: 60, width: 60, height: 60 });
    state.addShape("rect", { name: "Right", x: 180, y: 60, width: 60, height: 60 });
  });
  const canvas = page.getByLabel("Canvas workspace", { exact: true });
  const drawing = canvas.locator(".konvajs-content");
  await expect.poll(async () => {
    const box = await drawing.boundingBox();
    return box ? box.width / box.height : 0;
  }).toBeCloseTo(460 / 300, 2);
  const box = await drawing.boundingBox();
  const at = (x, y) => ({ x: box.x + x * box.width / 460, y: box.y + y * box.height / 300 });
  const overlap = at(195, 92);
  await page.mouse.click(overlap.x, overlap.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Select Middle", exact: true }).click();
  await expect(page.getByRole("button", { name: "Middle", exact: true })).toHaveAttribute("aria-pressed", "true");
  const left = at(82, 92);
  await page.keyboard.down("Alt");
  await page.mouse.move(left.x, left.y);
  await expect(page.getByText("40 px", { exact: true })).toBeVisible();
  await page.keyboard.up("Alt");
  await expect(page.getByText("40 px", { exact: true })).toHaveCount(0);
  await canvas.focus();
  await page.keyboard.press("]");
  await expect(page.getByRole("button", { name: "Left", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menuitem", { name: "Zoom to selection" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Canvas zoom 250%/ })).toBeVisible();
});

test("carousel sections duplicate, move, and export only their pages after preflight", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Page 1", exact: true }).and(page.locator('[aria-roledescription="sortable"]')).click();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ name: "Cover", section: "Launch", width: 300, height: 300, layers: [] });
    state.addSlide();
    state.updateSlide({ name: "Detail", section: "Launch", width: 300, height: 300, layers: [] });
    state.arrangePageSection("Launch", "duplicate");
    state.arrangePageSection("Launch copy", "up");
  });
  const titles = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    return useEditorStore.getState().project.slides.map(page => page.section);
  });
  expect(titles).toEqual(["Launch copy", "Launch copy", "Launch", "Launch"]);
  await page.getByRole("button", { name: /Command palette/ }).click();
  await page.getByRole("textbox", { name: "Search commands" }).fill("Batch export profiles");
  await page.getByRole("button", { name: /Batch export profiles/i }).click();
  const dialog = page.getByRole("dialog", { name: "Batch export profiles" });
  await dialog.getByLabel("Select carousel section").selectOption("Launch");
  await expect(dialog.getByText("2 pages selected · Ready to export")).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export ZIP" }).click();
  const archive = unzipSync(await readFile(await (await download).path()));
  expect(Object.keys(archive).filter(key => key.endsWith(".png"))).toHaveLength(2);
});

test("replacing a canvas image retains the layer identity and framing", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Page 1", exact: true }).and(page.locator('[aria-roledescription="sortable"]')).click();
  const fixture = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const { ingestImage } = await import("/src/lib/image-ingest.ts");
    const canvas = document.createElement("canvas");
    canvas.width = 60; canvas.height = 40;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#aa0000"; ctx.fillRect(0, 0, 60, 40);
    const image = await ingestImage(new File([await new Promise(resolve => canvas.toBlob(resolve))], "original.png", { type: "image/png" }));
    const state = useEditorStore.getState();
    state.updateSlide({ width: 460, height: 300, layers: [] });
    state.registerAsset(image.id, { name: "Original", url: image.previewUrl, width: image.width, height: image.height });
    state.placeImage(image.id);
    const id = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(id, { x: 60, y: 60, width: 100, height: 80, crop: { x: 0.3, y: 0.4, zoom: 1.5 } });
    ctx.fillStyle = "#0000aa"; ctx.fillRect(0, 0, 60, 40);
    return { id, assetId: image.id, png: canvas.toDataURL().split(",")[1] };
  });
  await page.getByLabel("Canvas workspace").focus();
  await page.keyboard.press("Shift+F10");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Replace image in place" }).click();
  await (await chooser).setFiles({ name: "new.png", mimeType: "image/png", buffer: Buffer.from(fixture.png, "base64") });
  const image = () => page.evaluate(async id => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    return activeSlide(useEditorStore.getState()).layers.find(layer => layer.id === id);
  }, fixture.id);
  await expect.poll(async () => (await image()).assetId).not.toBe(fixture.assetId);
  expect(await image()).toMatchObject({ id: fixture.id, x: 60, y: 60, width: 100, height: 80, crop: { x: 0.3, y: 0.4, zoom: 1.5 } });
  const before = (await image()).assetId;
  await page.getByLabel("Replace selected image").setInputFiles({ name: "inspector.png", mimeType: "image/png", buffer: Buffer.from(fixture.png, "base64") });
  await expect.poll(async () => (await image()).assetId).not.toBe(before);
  await page.getByRole("button", { name: "Present design", exact: true }).click();
  await page.getByRole("button", { name: "Exit preview", exact: true }).click();
  await expect(page.getByLabel("Replace selected image")).toBeVisible();
  expect(await image()).toMatchObject({ id: fixture.id, crop: { x: 0.3, y: 0.4, zoom: 1.5 } });
});
