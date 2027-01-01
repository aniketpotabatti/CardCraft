import { test, expect } from "@playwright/test";

async function editor(page, { reload = false } = {}) {
  if (reload) await page.reload();
  else await page.goto("/#/editor");
  await page.getByText("Saved locally", { exact: true }).first().waitFor();
  await page.getByRole("button", {name:"Page 1", exact:true}).and(page.locator('[aria-roledescription="sortable"]')).click();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
}

test("wheel navigation, Space, fit and persistent ruler guides", async ({page}) => {
  await editor(page);
  const workspace = page.getByLabel("Canvas workspace");
  const canvas = page.locator(".konvajs-content");
  const before = await canvas.boundingBox();
  const x = before.x + before.width * .35, y = before.y + before.height * .4;
  await workspace.dispatchEvent("wheel", {ctrlKey:true, deltaY:-50, clientX:x, clientY:y});
  await expect.poll(async () => (await canvas.boundingBox()).width).toBeGreaterThan(before.width);
  const zoomed = await canvas.boundingBox();
  expect(Math.abs(zoomed.x + zoomed.width * .35 - x)).toBeLessThan(2);
  await workspace.dispatchEvent("wheel", {deltaX:30, deltaY:20});
  await expect.poll(async () => Math.round((await canvas.boundingBox()).x - zoomed.x)).toBe(-30);
  await workspace.focus();
  await page.keyboard.down("Space");
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+70,y+20,{steps:6});
  await page.mouse.up();
  await page.keyboard.up("Space");
  await expect.poll(async () => Math.round((await canvas.boundingBox()).x - zoomed.x)).toBe(40);
  await page.getByTitle("Fit page",{exact:true}).click();
  await expect.poll(async () => Math.round((await canvas.boundingBox()).x)).toBe(Math.round(before.x));
  await page.getByTitle("Toggle rulers").click();
  for (const title of ["Horizontal ruler","Vertical ruler"]) {
    const ruler = await page.getByTitle(title).boundingBox();
    await page.mouse.move(ruler.x+ruler.width/2,ruler.y+ruler.height/2);
    await page.mouse.down();
    await page.mouse.move(x,y,{steps:5});
    await page.mouse.up();
  }
  await expect(page.getByTitle("Drag guide outside page to remove")).toHaveCount(2);
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  // Navigating to the same hash can leave the existing editor mounted.
  await editor(page, { reload: true });
  await expect(page.getByTitle("Toggle rulers")).toHaveAttribute("aria-pressed", "false");
  await page.getByTitle("Toggle rulers").click();
  await expect(page.getByTitle("Drag guide outside page to remove")).toHaveCount(2);
});

test("board minimap, fit all and frame label focus", async ({page}) => {
  await editor(page);
  for (let i=0;i<4;i++) await page.getByRole("button",{name:"Add page",exact:true}).click();
  await page.getByRole("button",{name:"Toggle infinite canvas"}).click();
  await page.getByLabel("Board minimap").getByRole("button").first().click();
  await page.getByTitle("Fit board").click();
  const board = page.getByLabel("Infinite canvas",{exact:true});
  const bounds = await board.boundingBox();
  for (const card of await board.locator("article").all()) {
    const box = await card.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(bounds.y);
    expect(box.y+box.height).toBeLessThanOrEqual(bounds.y+bounds.height);
  }
  await board.getByText("1. Page 1",{exact:true}).dblclick();
  await expect(page.getByLabel("Canvas workspace")).toBeVisible();
});

test("cycle overlapping layers, measure gaps, select behind and zoom", async ({page}) => {
  await editor(page);
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const state = useEditorStore.getState();
    state.updateSlide({layers:[],width:500,height:300,autoLayout:undefined});
    const result = [];
    for (const x of [100,100,300]) {
      state.addShape("rect",{x,y:100,width:100,height:100});
      result.push(useEditorStore.getState().selectedLayerIds[0]);
    }
    state.selectLayer(null);
    return result;
  });
  const canvas = page.locator(".konvajs-content");
  await expect.poll(async () => {
    const box = await canvas.boundingBox();
    return box.width / box.height;
  }).toBeCloseTo(5/3,2);
  const box = await canvas.boundingBox();
  const selected = () => page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().selectedLayerIds);
  const x = box.x + box.width * .3, y = box.y + box.height / 2;
  await page.mouse.click(x,y);
  const first = (await selected())[0];
  expect(ids.slice(0,2)).toContain(first);
  await page.keyboard.down("Alt");
  await page.mouse.click(x,y);
  await expect.poll(selected).toEqual(ids.slice(0,2).filter(id => id !== first));
  await page.mouse.move(box.x + box.width * .7,y);
  await expect(page.getByText("100 px",{exact:true}).first()).toBeVisible();
  await page.keyboard.up("Alt");
  await page.getByLabel("Canvas workspace").press("2");
  await expect.poll(async () => (await canvas.boundingBox()).width).toBeGreaterThan(box.width);
});
