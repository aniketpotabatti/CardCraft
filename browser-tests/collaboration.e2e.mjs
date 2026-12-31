import { expect, test } from "@playwright/test";

test("a room host and a joining tab exchange edits without public signaling", async ({ page, context }) => {
  await context.routeWebSocket(/^wss:\/\//, () => {});
  const peer = await context.newPage();
  async function openRoom(tab) {
    await tab.goto("/#/editor");
    await tab.getByRole("button", { name: "Open share and export menu" }).click();
    await tab.getByRole("button", { name: "Collaborate", exact: true }).click();
    await tab.getByRole("button", { name: "Open Live Collaboration Room" }).click();
    await tab.getByLabel("Shared passphrase").fill("local-test-only");
  }
  await openRoom(page);
  await page.getByRole("button", { name: "Create room", exact: true }).click();
  const room = await page.getByText("Connected to room").locator("span").innerText();
  const selection = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.addSlide();
    editor.addFrame(20, 30, 140, 150);
    const state = useEditorStore.getState();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.copiedLink = text; } } });
    return [state.selectedSlideId, state.selectedLayerIds[0]];
  });
  await page.getByRole("button", { name: "Copy selection link" }).click();
  const link = await page.evaluate(() => window.copiedLink);
  expect(new URL(link).searchParams.get("room")).toBe(room);
  expect(link).not.toContain("local-test-only");
  await peer.goto(link);
  await expect(peer.getByLabel("Room code")).toHaveValue(room);
  const selected = () => peer.evaluate(async () => {
    const state = (await import("/src/model/store.ts")).useEditorStore.getState();
    return [state.selectedSlideId, state.selectedLayerIds[0]];
  });
  expect(await selected()).not.toEqual(selection);
  await peer.getByLabel("Shared passphrase").fill("local-test-only");
  await peer.getByRole("button", { name: "Join room", exact: true }).click();
  await expect.poll(selected).toEqual(selection);
  await expect(peer.getByText("Connected to room")).toBeVisible();
  for (const tab of [page, peer]) await tab.getByRole("button", { name: "Close collaboration" }).click();
  await peer.getByLabel("Project name").fill("Changed by peer");
  await expect(page.getByLabel("Project name")).toHaveValue("Changed by peer");
  await page.getByLabel("Project name").fill("Changed by host");
  await expect(peer.getByLabel("Project name")).toHaveValue("Changed by host");
});
