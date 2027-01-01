import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("preview zoom works in all modes and leaves editor zoom intact", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.addSlide();
    state.setZoom(0.8);
    localStorage.setItem("cardcraft:prototype-device", "iPad mini");
    localStorage.setItem("cardcraft:prototype-orientation", "landscape");
  });
  await page.getByRole("button", { name: "Present design" }).click();
  const tabs = page.getByRole("group", { name: "Preview mode" });
  const zoom = page.getByLabel("Preview zoom level");
  await expect(zoom).toHaveText("100%");
  const canvas = page.locator(".konvajs-content");
  const before = await canvas.boundingBox();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(zoom).toHaveText("125%");
  await expect.poll(async () => (await canvas.boundingBox()).height).toBeGreaterThan(before.height);
  await expect.poll(() => page.getByLabel("Canvas workspace").evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await tabs.getByRole("button", { name: "feed", exact: true }).click();
  const feed = page.getByRole("article", { name: "Social feed mockup" });
  await expect(feed).toBeVisible();
  const large = await feed.boundingBox();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(zoom).toHaveText("100%");
  await expect.poll(async () => (await feed.boundingBox()).width).toBeLessThan(large.width);
  await tabs.getByRole("button", { name: "story", exact: true }).click();
  await expect(page.getByLabel("Story mockup", { exact: true })).toBeVisible();
  await tabs.getByRole("button", { name: "device", exact: true }).click();
  await expect(page.getByLabel("iPad mini device preview")).toContainText("Landscape");
  await page.getByLabel("Jump to preview page").selectOption({ index: 0 });
  await expect(page.getByText("1 of 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.keyboard.press("0");
  await expect(zoom).toHaveText("100%");
  await page.keyboard.press("Escape");
  await expect(tabs).toHaveCount(0);
  expect(await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().zoom)).toBe(0.8);
});

test("preview safe areas, crop, playback and mockup PNG work without editing the page", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.addSlide();
  });
  await page.getByRole("button", { name: "Present design" }).click();
  const tabs = page.getByRole("group", { name: "Preview mode" });
  await tabs.getByRole("button", { name: "story", exact: true }).click();
  await page.getByRole("button", { name: "Safe area", exact: true }).click();
  await expect(page.getByText("Story / Reel UI safe area", { exact: true })).toBeVisible();
  await page.getByLabel("Platform crop", { exact: true }).selectOption("square");
  const stage = page.locator(".konvajs-content");
  await expect.poll(async () => {
    const box = await stage.boundingBox();
    return Math.abs(box.width - box.height);
  }).toBeLessThan(2);
  await page.getByLabel("Jump to preview page").selectOption({ index: 0 });
  await stage.evaluate(element => {
    const touch = (clientX, clientY) => new Touch({ identifier: 1, target: element, clientX, clientY });
    const start = touch(180, 100), end = touch(105, 103);
    element.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start], changedTouches: [start] }));
    element.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [end] }));
  });
  await expect(page.getByText("2 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Jump to preview page").selectOption({ index: 0 });
  await page.getByRole("button", { name: "Autoplay", exact: true }).click();
  await expect(page.getByText("2 of 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await tabs.getByRole("button", { name: "feed", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG", exact: true }).click();
  const exported = await download;
  expect(exported.suggestedFilename()).toBe("untitled-cards-feed-preview.png");
  const bytes = await readFile(await exported.path());
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([760, 960]);
  const sample = await page.evaluate(async base64 => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return [[300, 40], [300, 240]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
  }, bytes.toString("base64"));
  expect(sample[0][0]).toBeGreaterThan(220);
  expect(sample[1][0]).toBeLessThan(80);
  await expect(page.getByRole("status").filter({ hasText: "Preview image downloaded." })).toBeVisible();
  const dimensions = await page.evaluate(async () => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    const slide = activeSlide(useEditorStore.getState());
    return [slide.width, slide.height];
  });
  expect(dimensions).toEqual([1080, 1350]);
});
