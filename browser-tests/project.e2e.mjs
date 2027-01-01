import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function projectMenu(page) {
  await page.getByRole("button", { name: "Open share and export menu" }).click();
  await page.getByRole("button", { name: "Project", exact: true }).click();
}

async function backup(page, path) {
  await projectMenu(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: /Save Project File/ }).click();
  await (await downloading).saveAs(path);
  return JSON.parse(await readFile(path, "utf8"));
}

async function openFile(page, file) {
  await projectMenu(page);
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Open Project File/ }).click();
  await (await choosing).setFiles(file);
}

test("copying a 100-page project preserves comment anchors and prototype destinations", async ({ page }, info) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  const original = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const s = useEditorStore.getState();
    s.addText();
    return useEditorStore.getState().project;
  });
  const slide = original.slides[0];
  original.slides = Array.from({ length: 100 }, (_, i) => ({
    ...slide, id: "page-" + i, layers: [{ ...slide.layers.at(-1), id: "link-" + i, prototypeTargetSlideId: "page-99" }],
  }));
  original.comments = [{ id: "review", body: "Check link", slideId: "page-0", layerId: "link-0", createdAt: 1 }];
  await openFile(page, { name: "deck.cardcraft", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ project: original })) });
  await page.getByRole("button", { name: "Import as copy" }).click();
  await expect(page.getByLabel("Project name")).toHaveValue(original.name + " copy");
  const { project } = await backup(page, info.outputPath("copy.cardcraft"));
  expect(project.slides).toHaveLength(100);
  expect(project.slides[0].layers[0].prototypeTargetSlideId).toBe(project.slides[99].id);
  expect(project.comments[0]).toMatchObject({ slideId: project.slides[0].id, layerId: project.slides[0].layers[0].id });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("Project name")).toHaveValue(original.name + " copy");
});

test("a backup missing a referenced image reports the error and keeps the open project", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  const project = await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().project);
  project.slides[0].background = { kind: "image", assetId: "missing", blur: 0, dim: 0, crop: { x: 0.5, y: 0.5, zoom: 1 } };
  await openFile(page, { name: "missing.cardcraft", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ project })) });
  await expect(page.getByRole("alert")).toContainText("Missing dependencies: missing");
  await expect(page.getByRole("button", { name: "Import as copy" })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Project name")).toHaveValue(project.name);
});

test("switching projects preserves the edited project after reload", async ({ page }) => {
  await page.goto("/#/editor");
  const name = page.getByLabel("Project name");
  await name.fill("Poster A");
  await page.getByTitle("Open saved projects").click();
  await page.getByRole("button", { name: "New project" }).click();
  await expect(name).not.toHaveValue("Poster A");
  await name.fill("Poster B");
  await expect(page.getByText("Saved locally", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue("Poster B");
  await page.getByTitle("Open saved projects").click();
  await page.getByRole("button", { name: "Delete Poster A" }).locator("..").getByRole("button", { name: "Open", exact: true }).click();
  await expect(name).toHaveValue("Poster A");
});

test("an aborted import transaction keeps the active project on reload", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").fill("Working project");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  const project = await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().project);
  const imported = { ...project, id: "aborted-import", name: "Incoming project" };
  await openFile(page, { name: "incoming.cardcraft", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ project: imported })) });
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      const request = put.call(this, value, key);
      if (key === "card-studio:project:aborted-import") request.addEventListener("success", () => this.transaction.abort());
      return request;
    };
  });
  const error = page.waitForEvent("dialog").then(async dialog => { const message = dialog.message(); await dialog.accept(); return message; });
  await page.getByRole("button", { name: "Replace current project" }).click();
  expect(await error).toContain("could not be imported");
  await page.reload();
  await expect(page.getByLabel("Project name")).toHaveValue("Working project");
});

test("a downloaded project restores its embedded image in fresh browser storage", async ({ page, browser }, info) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").fill("Image backup");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#d02570";
    ctx.fillRect(0, 0, 8, 8);
    const png = await new Promise(resolve => canvas.toBlob(resolve));
    const { ingestImage } = await import("/src/lib/image-ingest.ts");
    const { useEditorStore } = await import("/src/model/store.ts");
    const image = await ingestImage(new File([png], "swatch.png", { type: "image/png" }));
    const editor = useEditorStore.getState();
    editor.registerAsset(image.id, { name: "swatch.png", url: image.previewUrl, width: image.width, height: image.height });
    editor.placeImage(image.id);
  });
  await expect.poll(() => page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    return Object.keys(useEditorStore.getState().assets).length;
  })).toBeGreaterThan(0);
  const path = info.outputPath("original.cardcraft");
  const original = await backup(page, path);
  expect(Object.keys(original.assetBlobs)).toHaveLength(1);
  const fresh = await browser.newContext({ baseURL: info.project.use.baseURL });
  try {
    const restored = await fresh.newPage();
    await restored.goto("/#/editor");
    await projectMenu(restored);
    const choosing = restored.waitForEvent("filechooser");
    await restored.getByRole("button", { name: /Open Project File/ }).click();
    await (await choosing).setFiles(path);
    await restored.getByRole("button", { name: "Replace current project" }).click();
    await expect(restored.getByLabel("Project name")).toHaveValue("Image backup");
    await restored.reload();
    const copy = await backup(restored, info.outputPath("restored.cardcraft"));
    expect(copy.assetBlobs).toEqual(original.assetBlobs);
    expect(copy.project.slides).toEqual(original.project.slides);
  } finally {
    await fresh.close();
  }
});
