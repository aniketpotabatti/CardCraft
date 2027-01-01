import { expect, test } from "@playwright/test";

test("place a video using the media shortcut and play it in presentation", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  const alerts = [];
  page.on("dialog", async dialog => { alerts.push(dialog.message()); await dialog.dismiss(); });
  const choosing = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+Shift+k");
  await (await choosing).setFiles("browser-tests/fixtures/motion.webm");
  await expect.poll(async () => alerts[0] || await page.locator(".konvajs-content").isVisible()).toBe(true);
  await page.getByRole("button", { name: "Present design", exact: true }).click();
  await expect.poll(() => page.evaluate(async () => {
    const stage = (await import("/src/editor/canvas/stage-ref.ts")).getStudioStage();
    return stage?.find("Image").some(node => node.image() instanceof HTMLVideoElement && !node.image().paused);
  })).toBe(true);
});

test("choose and draw every shape, then switch between drawing strokes", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  for (const [name, tool] of [["Rectangle","rect"],["Line","line"],["Arrow","arrow"],["Ellipse","ellipse"],["Polygon","polygon"],["Star","star"],["Pen","pen"],["Brush","brush"],["Pencil","pencil"]]) {
    const ink = ["pen","brush","pencil"].includes(tool);
    if (ink) {
      await page.getByRole("button", { name: new RegExp("^" + name + " \\(") }).click();
      await page.getByRole("spinbutton", { name: "Stroke weight" }).fill("7");
    } else {
      await page.getByRole("button", { name: "Shape tools menu" }).click();
      await page.getByRole("menuitem", { name: new RegExp("^" + name) }).click();
    }
    const overlay = page.getByLabel(tool + " drawing surface");
    await expect(overlay).toBeVisible();
    const box = await overlay.boundingBox();
    const x = box.x + box.width * 0.28, y = box.y + box.height * 0.32;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 42, y + 23, { steps: 4 });
    await page.mouse.up();
    if (tool === "pen") { await page.mouse.click(x + 56, y + 40); await page.keyboard.press("Enter"); }
    await expect.poll(() => page.evaluate(async () => {
      const { activeLayer, useEditorStore } = await import("/src/model/store.ts");
      const layer = activeLayer(useEditorStore.getState());
      return [layer?.shape, layer?.strokeWidth];
    })).toEqual([tool, ink ? 7 : ["line","arrow"].includes(tool) ? 1 : undefined]);
  }
});
