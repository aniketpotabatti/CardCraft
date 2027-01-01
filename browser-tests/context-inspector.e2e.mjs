import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
});

test("property search, keyboard arithmetic, scrubbing, reset and remembered sections", async ({page}) => {
  const panel = page.locator("[data-inspector]");
  const field = name => panel.getByRole("spinbutton", {name, exact:true});
  const heading = name => panel.getByRole("heading", {name, exact:true});
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(null));
  await expect(heading("Canvas")).toBeVisible();
  await expect(heading("Watermark")).toBeVisible();
  await expect(heading("Export")).toBeVisible();
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().addShape("rect"));
  await expect(heading("Typography")).toHaveCount(0);
  const search = panel.getByPlaceholder("Search properties");
  await search.fill("width");
  await expect(heading("Position")).toBeVisible();
  await expect(heading("Appearance")).toHaveCount(0);
  await field("W").fill("1080/2");
  await field("W").press("Tab");
  await expect(field("H")).toBeFocused();
  await expect(field("W")).toHaveValue("540");
  await field("W").fill("1/0");
  await field("W").press("Enter");
  await expect(field("W")).toHaveValue("540");
  await search.fill("");
  const label = field("X").locator("..").locator("span");
  await label.scrollIntoViewIfNeeded();
  const box = await label.boundingBox();
  const start = Number(await field("X").inputValue());
  await page.mouse.move(box.x+2,box.y+5);
  await page.mouse.down();
  await page.mouse.move(box.x+32,box.y+5,{steps:5});
  await page.mouse.up();
  await expect(field("X")).toHaveValue(String(start+30));
  await label.dblclick();
  await expect(field("X")).toHaveValue("0");
  await heading("Position").click();
  await expect(field("X")).toHaveCount(0);
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.reload();
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().addShape("rect"));
  await expect(heading("Position").getByRole("button")).toHaveAttribute("aria-expanded","false");
});

test("shared values, copy appearance, group and reset linked text", async ({page}) => {
  const panel = page.locator("[data-inspector]");
  const ids = await page.evaluate(async () => {
    const {useEditorStore: store} = await import("/src/model/store.ts");
    const state = store.getState();
    state.updateSlide({layers:[]});
    state.addShape("rect",{opacity:0.4, blendMode:"multiply"});
    const a = store.getState().selectedLayerIds[0];
    state.addShape("rect",{opacity:1});
    const b = store.getState().selectedLayerIds[0];
    state.selectLayer(a);
    return [a,b];
  });
  const select = list => page.evaluate(async ids => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayers(ids),list);
  await panel.getByTitle("Copy style").click();
  await select([ids[1]]);
  await panel.getByTitle("Paste style").click();
  await expect(panel.getByLabel("Blend mode")).toHaveValue("multiply");
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().updateLayer(id,{opacity:1}), ids[1]);
  await select(ids);
  const opacity = panel.getByLabel("Opacity %", {exact:true});
  await expect(opacity).toHaveAttribute("placeholder","Mixed");
  await expect(opacity).toHaveValue("");
  await opacity.fill("30+20");
  await opacity.press("Enter");
  await expect(opacity).toHaveValue("50");
  await page.evaluate(async ids => {
    const {useEditorStore: store} = await import("/src/model/store.ts");
    const state = store.getState();
    state.addText("Original");
    const child = store.getState().selectedLayerIds[0];
    state.groupLayers([...ids, child]);
    const group = store.getState().selectedLayerIds[0];
    state.publishComponent(group, "Header");
    state.updateLayer(child, {text:"Override"});
    state.selectLayer(group);
  },ids);
  await expect(panel.getByLabel("Component variant")).toBeVisible();
  await panel.getByText("Reset overrides").click();
  const text = await page.evaluate(async () => {
    const {useEditorStore: store,activeSlide} = await import("/src/model/store.ts");
    const layer = activeSlide(store.getState()).layers.find(item => item.type === "text");
    store.getState().selectLayer(layer.id);
    return layer.text;
  });
  expect(text).toBe("Original");
  await expect(panel.getByRole("heading",{name:"Typography"})).toBeVisible();
});

test("frame, vector, and image expose relevant controls", async ({page}) => {
  const panel = page.locator("[data-inspector]");
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().addFrame(10,10,500,500));
  await expect(panel.getByText("Clip content",{exact:true})).toBeVisible();
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().addShape("arrow"));
  await expect(panel.getByRole("heading",{name:"Stroke"})).toBeVisible();
  await expect(panel.getByRole("heading",{name:"Fill"})).toHaveCount(0);
  await page.evaluate(async () => {
    const state = (await import("/src/model/store.ts")).useEditorStore.getState();
    state.registerAsset("sample", {url:"data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>')});
    state.placeImage("sample");
  });
  const exposure = panel.getByLabel("Exposure", {exact:true});
  await exposure.fill("25");
  await exposure.press("Enter");
  await expect(exposure).toHaveValue("25");
  await panel.getByText("Reset adjustments",{exact:true}).click();
  await expect(exposure).toHaveValue("0");
});
