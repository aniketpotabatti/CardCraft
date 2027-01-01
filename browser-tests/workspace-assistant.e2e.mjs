import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
}

function tool(page, name) {
  return page.getByRole("navigation", { name: "Open workspace panel" }).getByRole("button", { name, exact: true });
}

test("File reveals nested canvas selections and Assets preserves category, search and scroll", async ({ page }) => {
  await openEditor(page);
  const rail = page.getByRole("navigation", { name: "Open workspace panel" });
  await expect(rail.getByRole("button")).toHaveCount(3);
  const [frame, child] = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const editor = useEditorStore.getState();
    editor.updateSlide({ layers: [], name: "Launch Page", width: 400, height: 400 });
    editor.addFrame(25, 25, 260, 260);
    const frame = useEditorStore.getState().selectedLayerIds[0];
    editor.addShape("rect", { name: "Nested Card", x: 90, y: 65, width: 90, height: 90 });
    const child = useEditorStore.getState().selectedLayerIds[0];
    editor.selectLayer(null);
    editor.setZoom(1.23);
    return [frame, child];
  });
  await page.getByRole("button", { name: "Collapse frame", exact: true }).click();
  await expect(page.getByRole("button", { name: "Nested Card", exact: true })).toHaveCount(0);
  const canvas = page.locator(".konvajs-content");
  await page.getByLabel("Canvas workspace").focus();
  const area = await canvas.boundingBox();
  await page.mouse.move(area.x + area.width * 0.3, area.y + area.height * 0.32);
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.3 + 39, area.y + area.height * 0.32 + 24);
  await page.mouse.up();
  await page.keyboard.up("Space");
  await expect.poll(async () => (await canvas.boundingBox()).x).toBeGreaterThan(area.x + 25);
  const panned = await canvas.boundingBox();
  await page.keyboard.down("Control");
  await page.mouse.click(panned.x + panned.width * 0.33, panned.y + panned.height * 0.27);
  await page.keyboard.up("Control");
  const row = page.getByRole("button", { name: "Nested Card", exact: true });
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Collapse frame", exact: true })).toBeVisible();

  await tool(page, "Assets").click();
  await page.getByRole("button", { name: "Layouts", exact: true }).click();
  await page.keyboard.press("/");
  const layoutSearch = page.getByRole("textbox", { name: "Search layouts" });
  await expect(layoutSearch).toBeFocused();
  await layoutSearch.fill("quote");
  await expect(page.getByRole("img", { name: "Slide design preview" }).first()).toBeVisible();

  await tool(page, "File").click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await tool(page, "Assistant").click();
  await expect(page.getByRole("heading", { name: "New chat" })).toBeVisible();
  await tool(page, "Assets").click();
  await expect(layoutSearch).toHaveValue("quote");
  await expect(page.getByRole("button", { name: "Layouts", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await canvas.boundingBox()).toEqual(panned);
  const state = await page.evaluate(async () => {
    const editor = (await import("/src/model/store.ts")).useEditorStore.getState();
    return { ids: editor.selectedLayerIds, zoom: editor.zoom, name: editor.project.slides.find(item => item.id === editor.selectedSlideId)?.name };
  });
  expect(state).toEqual({ ids: [child], zoom: 1.23, name: "Launch Page" });

  await layoutSearch.press("Escape");
  await expect(layoutSearch).toHaveValue("");
  await layoutSearch.press("Escape");
  await expect(tool(page, "Assets")).toBeFocused();
  await expect(tool(page, "Assets")).toHaveAttribute("aria-expanded", "false");
  await tool(page, "File").click();
  await page.getByRole("button", { name: "Collapse frame", exact: true }).click();
  const fileSearch = page.getByRole("textbox", { name: "Search pages and layers" });
  await fileSearch.fill("Nested Card");
  await fileSearch.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(fileSearch).toHaveValue("");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect(frame).toBeTruthy();

  await tool(page, "Assets").click();
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  const assetScroll = page.getByRole("region", { name: "Asset previews" });
  const scrollY = await assetScroll.evaluate(el => { el.scrollTop = 180; return el.scrollTop; });
  expect(scrollY).toBeGreaterThan(0);
  await tool(page, "File").click();
  await tool(page, "Assets").click();
  await expect.poll(() => assetScroll.evaluate(el => el.scrollTop)).toBe(scrollY);
});

test("Gemini setup and drafts survive switching, rewriting targets the original layer, and results dock and pop out", async ({ page }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() { this.onresult?.({ results: [[{ transcript: "New season launch" }]] }); setTimeout(() => this.onend?.(), 0); }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    };
  });
  const calls = [];
  let resolveRequest;
  await page.route("https://generativelanguage.googleapis.com/v1beta/interactions", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,x-goog-api-key", "access-control-allow-methods": "POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const key = route.request().headers()["x-goog-api-key"];
    calls.push({ key, body: route.request().postDataJSON() });
    if (key === "test-old-key") return route.fulfill({ status: 403, headers, json: { error: { message: "Key test-old-key should never be displayed" } } });
    await new Promise(resolve => { resolveRequest = resolve; });
    await route.fulfill({ status: 200, headers, json: { steps: [{ type: "model_output", content: [{ type: "text", text: "1. A brighter tomorrow\n2. Ready to begin\n3. Something new" }] }] } });
  });
  await openEditor(page);
  const [first, second] = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({ layers: [] });
    state.addText("Original headline");
    const first = useEditorStore.getState().selectedLayerIds[0];
    state.updateLayer(first, { name: "Launch headline" });
    state.addText("Leave this alone");
    const second = useEditorStore.getState().selectedLayerIds[0];
    state.selectLayer(first);
    return [first, second];
  });
  const select = id => page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id), id);
  const layers = () => page.evaluate(async () => {
    const { activeSlide, useEditorStore } = await import("/src/model/store.ts");
    return activeSlide(useEditorStore.getState()).layers.map(({ text }) => text);
  });
  await tool(page, "Assistant").click();
  await expect(page.getByText("What’s next?", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Build with code" })).toBeDisabled();
  await page.getByRole("button", { name: "Tidy and polish" }).click();
  await page.getByRole("button", { name: "Make this caption shorter and more direct." }).click();
  const prompt = page.getByRole("textbox", { name: "Ask for changes" });
  const send = page.getByRole("button", { name: "Send prompt" });
  await expect(prompt).toHaveValue("Make this caption shorter and more direct.");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Enter a Gemini API key");
  await page.getByRole("button", { name: "Add to prompt" }).click();
  await page.getByRole("menuitem", { name: "Enter Gemini API key" }).click();
  const key = page.getByRole("dialog", { name: "Gemini API key" }).getByLabel("Gemini API key", { exact: true });
  await expect(key).toHaveAttribute("type", "password");
  await key.fill("test-old-key");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(prompt).toHaveValue("Make this caption shorter and more direct.");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Gemini rejected this API key");
  await expect(page.getByRole("alert")).not.toContainText("test-old-key");
  await page.getByRole("button", { name: "Edit Gemini API key" }).click();
  await key.fill("ignore-this");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(prompt).toHaveValue("Make this caption shorter and more direct.");
  await page.getByRole("button", { name: "Edit Gemini API key" }).click();
  await expect(key).toHaveValue("test-old-key");
  await key.fill("test-new-key");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Dictate prompt" }).click();
  await expect(prompt).toHaveValue(/New season launch$/);
  await send.click();
  await expect(send).toBeDisabled();
  await expect(page.getByText("Gemini is drafting alternatives…")).toBeVisible();
  await prompt.press("Enter");
  await tool(page, "File").click();
  await select(second);
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1].body).toMatchObject({ model: "gemini-3.8-flash", store: false });
  expect(calls[1].body.input).toContain("Original headline");
  expect(JSON.stringify(calls[1].body)).not.toContain("test-new-key");
  resolveRequest();
  await tool(page, "Assistant").click();
  await expect(page.getByText("Requested for Launch headline")).toBeVisible();
  await page.getByRole("button", { name: "Apply option 1 to Launch headline" }).click();
  expect(await layers()).toEqual(["A brighter tomorrow", "Leave this alone"]);
  await page.keyboard.press("Control+z");
  await expect.poll(layers).toEqual(["Original headline", "Leave this alone"]);

  await prompt.fill("Keep this draft");
  await page.getByRole("button", { name: "Pop out Assistant" }).click();
  await tool(page, "Assets").click();
  await expect(page.getByRole("button", { name: "Templates", exact: true })).toBeVisible();
  await expect(prompt).toHaveValue("Keep this draft");
  await expect(page.getByText("A brighter tomorrow")).toBeVisible();
  await page.getByRole("button", { name: "Dock Assistant" }).click();
  await expect(prompt).toHaveValue("Keep this draft");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().deleteLayer(id), first);
  await page.getByRole("button", { name: "Insert option 2 as text" }).click();
  expect(await layers()).toEqual(["Leave this alone", "Ready to begin"]);
  expect(await page.evaluate(async () => JSON.stringify((await import("/src/model/store.ts")).useEditorStore.getState().project))).not.toContain("test-new-key");
  await expect(page.getByRole("log", { name: "Assistant messages" })).not.toContainText("test-new-key");
  await select(null);
  await page.getByRole("button", { name: "Draft a caption", exact: true }).click();
  await expect(prompt).toHaveValue("Draft a caption for ");
  await prompt.fill("Draft a launch caption");
  await send.click();
  await expect.poll(() => calls.length).toBe(3);
  expect(calls[2].body.input).not.toContain("Existing caption");
  resolveRequest();
  const messages = page.getByRole("log", { name: "Assistant messages" });
  await expect(messages.getByText("Draft a launch caption", { exact: true })).toBeVisible();
  await messages.getByRole("button", { name: "Insert option 3 as text" }).last().click();
  expect(await layers()).toEqual(["Leave this alone", "Ready to begin", "Something new"]);
  const conversation = page.getByLabel("Assistant conversation");
  expect(await conversation.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(send).toBeInViewport();
});
