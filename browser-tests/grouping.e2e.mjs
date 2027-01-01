import { expect, test } from "@playwright/test";

test("group, rename, nest and ungroup layers without discarding them", async ({ page }) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [] });
    return ["First", "Second", "Third"].map((name, index) => {
      state.addShape("rect", { name, x: 90 + index * 120, y: 80, width: 100, height: 100 });
      return useEditorStore.getState().selectedLayerIds[0];
    });
  });
  await page.getByRole("button", { name: "First", exact: true }).click();
  await page.getByRole("button", { name: "Second", exact: true }).click({ modifiers: ["Control"] });
  await page.keyboard.press("Control+g");
  const group = page.getByRole("button", { name: "Group 1", exact: true });
  await expect(group).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  const positions = await page.evaluate(async ids => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    return ids.map(id => activeSlide(useEditorStore.getState()).layers.find(layer => layer.id === id).x);
  }, ids);
  expect(positions).toEqual([91, 211, 330]);
  await page.getByRole("button", { name: "Collapse group" }).click();
  await expect(page.getByRole("button", { name: "First", exact: true })).toHaveCount(0);
  await group.dblclick();
  await page.getByRole("textbox", { name: "Group name" }).fill("Header");
  await page.getByRole("textbox", { name: "Group name" }).press("Enter");
  await page.getByRole("button", { name: "Header", exact: true }).click();
  await page.getByRole("button", { name: "Third", exact: true }).click({ modifiers: ["Control"] });
  await page.keyboard.press("Control+g");
  await expect(page.getByRole("button", { name: "Group 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+Shift+g");
  const parentIds = await page.evaluate(async ids => {
    const { useEditorStore, activeSlide } = await import("/src/model/store.ts");
    return activeSlide(useEditorStore.getState()).layers.filter(layer => ids.includes(layer.id)).map(layer => layer.parentId ?? null);
  }, ids);
  expect(parentIds.filter(Boolean)).toHaveLength(2);
  await expect(page.getByRole("button", { name: "Header", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Group 2", exact: true })).toHaveCount(0);
});
