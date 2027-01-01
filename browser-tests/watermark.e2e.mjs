import { expect, test } from "@playwright/test";

test("custom watermark shows the brand above the handle and survives reload", async ({ page }) => {
  await page.goto("/#/editor");
  const ready = page.getByText("Saved locally", { exact: true }).first();
  await ready.waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Brand name", exact: true }).fill("Studio & Co.");
  await page.getByRole("textbox", { name: "Social handle", exact: true }).fill("@studioco");
  const marks = () => page.evaluate(async () => {
    const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
    return getStudioStage()?.findOne(".creator-watermark")?.find("Text").map(line => ({ text: line.text(), y: line.y() }));
  });
  const readLines = async () => (await marks())?.sort((a, b) => a.y - b.y).map(line => line.text);
  await expect.poll(readLines).toEqual(["Studio & Co.", "@studioco"]);
  await ready.waitFor();
  await page.reload();
  await ready.waitFor();
  await page.keyboard.press("v");
  await expect.poll(readLines).toEqual(["Studio & Co.", "@studioco"]);
  const download = page.waitForEvent("download");
  await page.evaluate(async () => (await import("/src/export/png.ts")).exportActivePng({ multiplier: 1 }));
  await expect((await download).suggestedFilename()).toMatch(/\.png$/);
});
