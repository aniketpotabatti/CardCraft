import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.goto("/#/editor");
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async () => {
    const {useEditorStore:store} = await import("/src/model/store.ts");
    const state = store.getState();
    state.updateSlide({layers:[]});
    state.addText("Hello world");
    state.updateLayer(store.getState().selectedLayerIds[0],{fontFamily:"Inter",fontSize:48,width:600});
  });
});

const selected = page => page.evaluate(async () => {
  const {activeLayers,useEditorStore} = await import("/src/model/store.ts");
  return activeLayers(useEditorStore.getState())[0];
});

test("rich text, paragraph layout, curve, fit and persistence", async ({page}) => {
  const field = page.getByLabel("Rich text",{exact:true});
  await field.focus();
  await field.press("Home");
  await field.press("Control+Shift+ArrowRight");
  const size = page.getByLabel("Selection size",{exact:true});
  await size.fill("72");
  await size.press("Enter");
  const weight = page.getByLabel("Selection weight",{exact:true});
  await weight.fill("700");
  await weight.press("Enter");
  await page.getByLabel("Selection color",{exact:true}).fill("#ff0000");
  await page.getByLabel("Selection highlight",{exact:true}).fill("#000000");
  await expect.poll(() => selected(page)).toMatchObject({spans:[{fontSize:72,fontWeight:700,color:"#ff0000",highlight:"#000000"}]});
  await page.getByLabel("List style").selectOption("bullet");
  await page.getByLabel("List style").selectOption("number");
  for (const name of ["Indent","Gap","Curve"]) {
    const control = page.locator("[data-inspector]").getByRole("spinbutton",{name,exact:true});
    await control.fill("12");
    await control.press("Enter");
  }
  await page.getByLabel("Auto-fit text").check();
  const layer = await selected(page);
  expect(layer).toMatchObject({list:"number",indent:12,paragraphGap:12,curve:12});
  expect(layer.fitHeight).toBeGreaterThan(0);
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.reload();
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.evaluate(async id => (await import("/src/model/store.ts")).useEditorStore.getState().selectLayer(id),layer.id);
  expect((await selected(page)).spans).toEqual(layer.spans);
});

test("variable font, favorites, project style and path", async ({page}) => {
  const panel = page.locator("[data-inspector]");
  await panel.locator("summary").filter({hasText:/^Inter$/}).click();
  await panel.getByTitle("Favorite Inter Variable").click();
  await panel.getByRole("button",{name:"Inter Variable",exact:true}).first().click();
  const axis = panel.getByLabel("Weight axis");
  await axis.fill("645");
  await axis.press("Enter");
  await panel.getByText("Project text styles",{exact:true}).click();
  page.once("dialog",dialog => dialog.accept("Campaign"));
  await panel.getByText("Save project style",{exact:true}).click();
  await expect(panel.getByLabel("Project text style",{exact:true})).toHaveValue("Campaign");
  await page.evaluate(async () => {
    const {useEditorStore:store} = await import("/src/model/store.ts");
    const state = store.getState();
    state.addShape("line",{width:600,height:80});
    state.selectLayer(state.selectedLayerIds[0]);
  });
  await panel.getByLabel("Text path",{exact:true}).selectOption({index:1});
  expect(await selected(page)).toMatchObject({fontWeight:645,fontFamily:"Inter Variable",textPath:expect.stringMatching(/^M/)});
});

test("convert real glyphs to editable vector geometry and undo",async ({page}) => {
  const panel = page.locator("[data-inspector]");
  await panel.getByText("Convert to outlines",{exact:true}).click();
  await expect.poll(async () => (await selected(page)).type,{timeout:12000}).toBe("shape");
  expect((await selected(page)).glyphs.length).toBeGreaterThan(10);
  await page.keyboard.press("Control+z");
  await expect.poll(() => selected(page)).toMatchObject({type:"text",text:"Hello world"});
});

test("replace a missing family and preserve font browser preferences", async ({page}) => {
  await page.evaluate(async () => {
    const state = (await import("/src/model/store.ts")).useEditorStore.getState();
    state.updateLayer(state.selectedLayerIds[0], {fontFamily:"Unavailable"});
  });
  const panel = page.locator("[data-inspector]");
  await panel.getByText("Replace missing Unavailable with Inter across pages").click();
  expect((await selected(page)).fontFamily).toBe("Inter");
  await panel.locator("summary").filter({hasText:/^Inter$/}).click();
  await panel.getByTitle("Favorite DM Sans").click();
  await panel.getByRole("button",{name:"DM Sans",exact:true}).first().click();
  await expect(panel.getByText("Recent",{exact:true})).toBeVisible();
  await expect(panel.getByText("Favorites",{exact:true})).toBeVisible();
  await expect(panel.getByText(/Pairs with Playfair Display/)).toBeVisible();
});
