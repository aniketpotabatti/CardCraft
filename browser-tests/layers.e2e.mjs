import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("preview, canvas and downloaded PNG agree on the frontmost layer", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").waitFor();
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const { createTextLayer } = await import("/src/model/document.ts");
    const state = useEditorStore.getState();
    const tile = document.createElement("canvas");
    tile.width = tile.height = 8;
    const ctx = tile.getContext("2d");
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(0, 0, 8, 8);
    state.registerAsset("green", { url: tile.toDataURL() });
    const bounds = { x: 0, y: 0, width: 256, height: 256, rotation: 0, opacity: 1, cornerRadius: 0 };
    state.updateSlide({
      width: 256, height: 256, autoLayout: undefined,
      layers: [
        createTextLayer({ text: "█", ...bounds, id: "text", align: "left", fontFamily: "monospace", fontSize: 140, lineHeight: 1, color: "#0000ff" }),
        { ...bounds, type: "image", id: "image", assetId: "green", crop: { x: 0.5, y: 0.5, zoom: 1 } },
        { ...bounds, type: "shape", id: "shape", shape: "rect", fill: "#ff0000" },
      ],
    });
  });
  await page.locator("article button[aria-pressed=true]").first().dblclick();
  await page.locator(".konvajs-content").waitFor();
  for (const [front, color] of [["shape","255,0,0"],["image","0,255,0"],["text","0,0,255"]]) {
    await page.evaluate(async id => {
      const { useEditorStore } = await import("/src/model/store.ts");
      useEditorStore.getState().moveLayer(id, "top");
    }, front);
    await expect.poll(() => page.evaluate(async () => {
      const { getStudioStage } = await import("/src/editor/canvas/stage-ref.ts");
      const stage = getStudioStage();
      const c = stage.toCanvas({ pixelRatio: 256 / stage.width() });
      return [...c.getContext("2d").getImageData(40, 60, 1, 1).data].slice(0, 3).join();
    })).toBe(color);
    const preview = page.getByRole("img", { name: /export preview$/ });
    const pixel = async url => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(img, 0, 0);
      return [...ctx.getImageData(40, 60, 1, 1).data].slice(0, 3).join();
    };
    await expect.poll(async () => page.evaluate(pixel, await preview.getAttribute("src"))).toBe(color);
    const downloaded = page.waitForEvent("download");
    await page.evaluate(async () => {
      const { exportActivePng } = await import("/src/export/png.ts");
      await exportActivePng({ multiplier: 1 });
    });
    const file = await (await downloaded).path();
    expect(await page.evaluate(pixel, "data:image/png;base64," + (await readFile(file)).toString("base64"))).toBe(color);
  }
});
