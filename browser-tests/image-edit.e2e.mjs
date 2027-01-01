import { test, expect } from "@playwright/test";

test("brand and reversible image edits", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/#/editor");
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  const logo = page.getByRole("img",{name:"CardCraft",exact:true});
  await expect(logo).toBeVisible();
  await logo.screenshot({path:"test-results/cardcraft-brand.png"});
  await page.evaluate(async () => {
    const state = (await import("/src/model/store.ts")).useEditorStore.getState();
    state.registerAsset("sample",{url:"/page-fold.png",width:1254,height:1254});
    state.placeImage("sample");
  });
  const panel = page.locator("[data-inspector]");
  const edit = async (name,value) => {
    const input = panel.getByLabel(name,{exact:true});
    await input.fill(String(value));
    await input.press("Enter");
    await expect(input).toHaveValue(String(value));
  };
  await edit("Crop rotation",25);
  await panel.getByText("1:1",{exact:true}).click();
  await panel.getByRole("combobox",{name:"Mask",exact:true}).selectOption({label:"Ellipse"});
  await edit("Brightness",27);
  await edit("Grain",8);
  await panel.getByText("Show original",{exact:true}).click();
  await expect(panel.getByLabel("Brightness",{exact:true})).toBeDisabled();
  await panel.getByText("Show edits",{exact:true}).click();
  const click = name => panel.getByText(name,{exact:true}).click();
  await click("Copy edits");
  await click("Adjustment presets");
  page.once("dialog", d => d.accept("Sunlit"));
  await click("Save preset");
  await click("Reset adjustments");
  await expect(panel.getByLabel("Brightness",{exact:true})).toHaveValue("0");
  await click("Sunlit");
  await expect(panel.getByLabel("Grain",{exact:true})).toHaveValue("8");
  await click("Reset adjustments");
  await click("Paste edits");
  await expect(panel.getByLabel("Brightness",{exact:true})).toHaveValue("27");
  await panel.getByLabel("Replace selected image").setInputFiles("public/page-fold.png");
  await expect.poll(() => page.evaluate(async () => {
    const {activeLayers,useEditorStore} = await import("/src/model/store.ts");
    return activeLayers(useEditorStore.getState())[0].assetId;
  })).not.toBe("sample");
  await expect(panel.getByLabel("Crop rotation",{exact:true})).toHaveValue("25");
  await expect(panel.getByLabel("Brightness",{exact:true})).toHaveValue("27");
  await click("Reset image crop");
  await expect(panel.getByLabel("Crop rotation",{exact:true})).toHaveValue("0");
});

test("rendered mask keeps center, clears corners and leaves source intact", async ({page}) => {
  await page.goto("/#/editor");
  const pixels = await page.evaluate(async () => {
    const {renderCrop} = await import("/src/editor/canvas/image-edit.ts");
    const {adjustedImage} = await import("/src/editor/canvas/paint-rendering.ts");
    const source = new Image();
    source.src = "data:image/svg+xml,"+encodeURIComponent('<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#404040"/></svg>');
    await source.decode();
    const edits = adjustedImage(source,{brightness:30});
    const crop = renderCrop(edits,{width:100,height:100,crop:{x:.5,y:.5,zoom:1},cropAngle:45,
      imageMask:{path:"M50 0L100 50L50 100L0 50Z"}});
    const ctx = crop.getContext("2d");
    const corner = ctx.getImageData(0,0,1,1).data[3];
    const center = ctx.getImageData(50,50,1,1).data[0];
    ctx.drawImage(source,0,0);
    return [corner,center,ctx.getImageData(50,50,1,1).data[0]];
  });
  expect(pixels).toEqual([0,94,64]);
});
