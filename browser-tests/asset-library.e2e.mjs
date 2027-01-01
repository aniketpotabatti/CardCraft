import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openAssets(page) {
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.getByRole("navigation", { name: "Open workspace panel" }).getByRole("button", { name: "Assets", exact: true }).click();
}

const edit = (page, fn) => page.evaluate(async source => {
  const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
  return new Function("store", "activeSlide", `return (${source})(store, activeSlide)`)(useEditorStore, activeSlide);
}, fn.toString());

test("replace one image occurrence and then the remaining project uses", async ({ page }) => {
  await openAssets(page);
  await page.getByRole("button", { name: "Media", exact: true }).click();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    const url = document.createElement("canvas").toDataURL();
    for (const id of ["Original", "Replacement"]) editor.registerAsset(id, { name: id, url, width: 300, height: 150 });
    editor.placeImage("Original");
    editor.placeImage("Original");
  });
  const tile = page.getByRole("img", { name: "Original", exact: true }).locator("../../..");
  await tile.getByRole("button", { name: "View usage" }).click();
  const dialog = page.getByRole("dialog", { name: "Image usage" });
  await expect(dialog.getByRole("button", { name: "Replace here" })).toHaveCount(2);
  await dialog.getByLabel("Replacement image").selectOption("Replacement");
  await dialog.getByRole("button", { name: "Replace here" }).first().click();
  await expect(dialog.getByRole("button", { name: "Replace here" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Replace across project" }).click();
  await expect(dialog.getByText("0 affected pages")).toBeVisible();
});

test("preview any page, insert a coordinated set, and undo it in one step", async ({ page }) => {
  await openAssets(page);
  await page.getByLabel("Filter templates by page count").selectOption("set");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Orbit Product Launch" }) });
  await card.getByRole("button", { name: "Preview template" }).click();
  const dialog = page.getByRole("dialog", { name: "Orbit Product Launch" });
  await dialog.getByRole("button", { name: "Orbit · The feature" }).click();
  await expect(dialog.getByRole("button", { name: "Orbit · The feature" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Add this page" }).click();
  expect(await edit(page, store => store.getState().project.slides.map(slide => slide.name))).toEqual(["Page 1", "Orbit · The feature"]);
  await card.getByRole("button", { name: "Preview template" }).click();
  await dialog.getByRole("button", { name: "Add all 5 pages" }).click();
  expect(await edit(page, store => store.getState().project.slides.map(slide => slide.name))).toEqual([
    "Page 1", "Orbit · The feature", "Orbit · Cover", "Orbit · The problem", "Orbit · The feature", "Orbit · The workflow", "Orbit · Call to action",
  ]);
  await edit(page, store => store.temporal.getState().undo());
  expect(await edit(page, store => store.getState().project.slides.length)).toBe(2);
  await page.getByLabel("Filter templates by page count").selectOption("single");
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "The Quiet Edit" })).toBeVisible();
});

test("apply a layout and insert a grouped typography preset as editable layers", async ({ page }) => {
  await openAssets(page);
  await page.getByRole("button", { name: "Layouts", exact: true }).click();
  await page.getByRole("textbox", { name: "Search layouts" }).fill("three-step");
  await page.getByRole("button", { name: /Three-step sequence/ }).click();
  const slotted = await edit(page, (store, active) => active(store.getState()).layers.map(layer => [layer.slotId, layer.y]));
  expect(slotted.map(([id]) => id)).toEqual(["text-title", "text-step-1", "text-step-2", "text-step-3"]);
  expect(new Set(slotted.map(([, y]) => y)).size).toBe(4);

  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("textbox", { name: "Search text presets" }).fill("editorial");
  await page.getByRole("button", { name: "Insert Editorial title" }).click();
  const items = await edit(page, (store, active) => {
    const state = store.getState();
    return active(state).layers.filter(layer => state.selectedLayerIds.includes(layer.id));
  });
  expect(items).toHaveLength(3);
  expect(items[0].groupId).toBeTruthy();
  expect(items.every(layer => layer.type === "text" && layer.groupId === items[0].groupId)).toBe(true);
  expect(items[1].fontFamily).toBe("Instrument Serif");
  await edit(page, store => store.temporal.getState().undo());
  expect(await edit(page, (store, active) => active(store.getState()).layers.length)).toBe(4);
});

test("search, credit, add and export a hotlinked Unsplash photo after reload", async ({ page }) => {
  const photo = {
    id: "photo-stub", description: "Green studio", photographer: "Sam Example",
    thumbnail: "https://images.unsplash.com/studio-thumb?ixid=example",
    url: "https://images.unsplash.com/studio-image?ixid=example",
    width: 800, height: 600,
    profile: "https://unsplash.com/@sam-example",
    page: "https://unsplash.com/photos/photo-stub",
    downloadLocation: "https://api.unsplash.com/photos/photo-stub/download?ixid=example",
  };
  let tracked = 0;
  await page.route("**/api/unsplash/search?*", route => {
    expect(new URL(route.request().url()).searchParams.get("q")).toBe("studio");
    return route.fulfill({ json: { photos: [photo], hasMore: false } });
  });
  await page.route("**/api/unsplash/download?*", route => {
    expect(route.request().method()).toBe("POST");
    expect(new URL(route.request().url()).searchParams.get("location")).toBe(photo.downloadLocation);
    tracked++;
    return route.fulfill({ json: {} });
  });
  const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOhkAAAAASUVORK5CYII=";
  await page.route("https://images.unsplash.com/**", route => route.fulfill({
    body: Buffer.from(pixel, "base64"), contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" },
  }));
  await openAssets(page);
  await page.getByRole("button", { name: "Media", exact: true }).click();
  await page.getByRole("button", { name: "Stock photos", exact: true }).click();
  await page.getByRole("textbox", { name: "Search Unsplash" }).fill("studio");
  await page.getByRole("button", { name: "Find stock photos" }).click();
  await expect(page.getByRole("link", { name: "Sam Example" })).toHaveAttribute("href", /utm_source=cardcraft/);
  await page.getByRole("button", { name: "Add Green studio to design" }).click();
  await expect(page.getByText("Photo added to your design.")).toBeVisible();
  expect(tracked).toBe(1);
  const readSource = (store, active) => {
    const state = store.getState();
    const image = active(state)?.layers.find(layer => layer.type === "image");
    return image && state.assets[image.assetId]?.url;
  };
  await expect.poll(() => edit(page, readSource)).toBe(photo.url);
  await expect(page.getByTitle("Save status and recovery")).toHaveText(/Saved locally|Synced/);
  await page.reload();
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await expect.poll(() => edit(page, readSource)).toBe(photo.url);
  await expect.poll(() => page.evaluate(async () => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    return getStudioStage()?.find("Image").some(node => node.image()?.src.includes("studio-image"));
  })).toBe(true);
  const download = page.waitForEvent("download");
  await page.evaluate(async () => (await import("/src/export/png.ts")).exportActivePng({ multiplier: 1 }));
  const file = await readFile(await (await download).path());
  expect(file.subarray(1, 4).toString()).toBe("PNG");
});

test("media pins and recent searches", async ({ page }) => {
  await openAssets(page);
  await page.getByRole("button", { name: "Media", exact: true }).click();
  await edit(page, store => {
    const url = document.createElement("canvas").toDataURL();
    for (const id of ["Apple", "Pear"]) store.getState().registerAsset(id, { name: id, url, width: 300, height: 150 });
  });
  await page.getByLabel("Pin Pear").click();
  await expect(page.locator('[aria-label^="Pin "]').first()).toHaveAttribute("aria-label", "Pin Pear");
  const input = page.getByLabel("Search your media");
  await input.fill("Apple");
  await input.press("Enter");
  await input.fill("");
  await page.getByText("Recent searches", { exact: true }).click();
  await page.getByRole("button", { name: "Apple", exact: true }).first().click();
  await expect(input).toHaveValue("Apple");
});

test("resize sections, filter layers and toggle multiple layers", async ({ page }) => {
  await page.goto("/#/editor");
  const divider = page.getByRole("separator", { name: "Resize pages and layers" });
  await divider.press("ArrowDown");
  await expect(divider).toHaveAttribute("aria-valuenow", "45");
  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", "45");
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const { createTextLayer } = await import("/src/model/document.ts");
    const layers = [1, 2].map(i => createTextLayer({ text: "Item " + i, x: 0, y: 100*i, width: 500 }));
    useEditorStore.getState().updateSlide({ layers });
    useEditorStore.getState().selectLayers(layers.map(item => item.id));
  });
  await page.getByTitle("Hide selected layers").click();
  await page.getByLabel("Filter layers", { exact: true }).selectOption("hidden");
  await expect(page.locator("[data-layer-row]")).toHaveCount(2);
  await page.getByTitle("Show selected layers").click();
  await expect(page.locator("[data-layer-row]")).toHaveCount(0);
});
