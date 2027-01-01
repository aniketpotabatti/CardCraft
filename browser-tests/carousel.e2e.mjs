import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";

async function open(page) {
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.evaluate(async()=>{
    const state=(await import("/src/model/store.ts")).useEditorStore.getState();
    state.registerAsset("sample",{url:"/after-hours.png",width:432,height:540});
  });
  await page.getByTitle("Carousel editor").click();
  return page.getByRole("dialog",{name:"Carousel editor"});
}
const slides=page=>page.evaluate(async()=>(await import("/src/model/store.ts")).useEditorStore.getState().project.slides);

test("arrange and style a deck, spread artwork and continue text",async({page})=>{
  const dialog=await open(page);
  const click=name=>dialog.getByText(name,{exact:true}).click();
  await click("Templates");
  await click("Insert cover");
  await click("Append closing page");
  await click("Page style");
  await dialog.getByLabel("Header").fill("Studio");
  await dialog.getByLabel("Footer").fill("Weekly");
  await dialog.getByLabel("Automatic page numbers").check();
  await click("Apply to all pages");
  const original=await slides(page);
  expect(original).toHaveLength(3);
  await dialog.getByLabel("Select page 1",{exact:true}).click();
  await dialog.getByLabel("Select page 3",{exact:true}).click();
  await click("Arrange");
  await click("Move selected (2)");
  const reordered=await slides(page);
  expect(reordered[1].id).toBe(original[2].id);
  expect(reordered[1].layers.find(l=>l.carouselPart==="number").text).toBe("2 / 3");
  await click("Spread");
  await dialog.getByLabel("Image from media").selectOption("sample");
  await click("Spread image");
  expect((await slides(page))[1].background.assetId).toBe("sample");
  await click("Spread artwork");
  await expect(dialog.getByRole("status")).toHaveText("Spread applied");
  await click("Add page");
  const blank=(await slides(page))[3];
  expect(blank.layers.map(l=>l.text)).toEqual(["Studio","Weekly","4 / 4"]);
  await click("Flow text");
  const text="A new chapter. ".repeat(120);
  await dialog.getByLabel("Long text").fill(text);
  await click("Continue across pages");
  await expect(dialog.getByRole("status")).toHaveText("Reading pages added");
  const added=(await slides(page)).slice(4);
  expect(added.length).toBeGreaterThan(1);
  expect(added.map(p=>p.layers[0].text).join("")).toBe(text);
});

test("duplicate, export multipage PDF and swipe in device preview",async({page})=>{
  const dialog=await open(page);
  await dialog.getByText("Duplicate carousel").click();
  const download=page.waitForEvent("download");
  await dialog.getByText("Export carousel PDF").click();
  const pdf=await readFile(await (await download).path(),"latin1");
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
  expect(pdf).toContain("/Count 2");
  await dialog.getByText("Mobile preview").click();
  await expect(page.getByLabel("Exit preview")).toBeVisible();
  await page.locator(".konvajs-content").first().evaluate(el=>{
    for(const [type,clientX] of [["touchstart",220],["touchend",30]]) {
      const point=new Touch({identifier:1,target:el,clientX,clientY:200});
      el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==="touchstart"?[point]:[],changedTouches:[point]}));
    }
  });
  await expect.poll(()=>page.evaluate(async()=>{
    const s=(await import("/src/model/store.ts")).useEditorStore.getState();
    return s.selectedSlideId===s.project.slides[1].id;
  })).toBe(true);
});
