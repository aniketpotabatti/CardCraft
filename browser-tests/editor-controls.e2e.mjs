import { expect, test } from "@playwright/test";

async function command(page, query) {
  await page.keyboard.press("Control+k");
  const search = page.getByLabel("Search commands");
  await search.fill(query);
  await search.press("Enter");
}

test.beforeEach(async ({page}) => {
  await page.setViewportSize({ width: 1520, height: 900 });
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async () => {
    const {useEditorStore: store} = await import("/src/model/store.ts");
    store.getState().addShape("rect");
    store.getState().addShape("rect");
  });
});

test("isolation, labels and nested context actions", async ({page}) => {
  const rows = page.locator("[data-layer-row]");
  const count = await rows.count();
  await page.getByTitle("Isolate selection").click();
  await expect(rows).toHaveCount(1);
  await page.getByLabel(/Layer actions for/).first().click();
  await page.getByRole("menuitem", {name:"Color label"}).hover();
  await page.getByRole("menuitem",{name:"Blue"}).click();
  await expect(rows).toHaveCSS("box-shadow", /59, 130, 246/);
  await page.getByText("Exit isolation", {exact:true}).click();
  await expect(rows).toHaveCount(count);
  await page.getByLabel("Canvas workspace", {exact:true}).press("Shift+F10");
  await expect(page.getByRole("menuitem",{name:"Duplicate"})).toContainText("Ctrl+D");
  await page.getByRole("menuitem",{name:"Arrange"}).click();
  await expect(page.getByRole("menuitem",{name:"Bring to Front"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem",{name:"Arrange"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("command ranking, preferences, property routing and numerical modifiers", async ({page}) => {
  const x = page.getByRole("spinbutton",{name:"X", exact:true});
  await x.fill("96");
  await x.press("Enter");
  await x.press("ArrowUp");
  await x.press("Shift+ArrowUp");
  await x.press("Alt+ArrowDown");
  await expect(x).toHaveValue("106.9");
  await x.locator("..").locator("span").dblclick();
  await expect(x).toHaveValue("0");
  await command(page,"edprf");
  await page.getByLabel("Snapping strength").selectOption("4");
  await page.getByLabel("Default units").selectOption("in");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog").getByRole("button").first()).toContainText("Editor preferences");
  await page.getByLabel("Search commands").fill("Inspect width");
  await page.getByLabel("Search commands").press("Enter");
  await expect(page.getByLabel("Search properties")).toHaveValue("Width");
  await expect(page.getByRole("spinbutton",{name:"W", exact:true}).locator("..")).toContainText("in");
});

test("recent tools, customization and overflow", async ({page}) => {
  await page.getByRole("button",{name:"Pen (P)", exact:true}).click();
  const more = page.getByTitle("More tools and customization");
  await more.click();
  await expect(page.getByRole("menuitem",{name:"Pen", exact:true})).toHaveCount(2);
  await page.getByLabel("Pin Frame").uncheck();
  await page.keyboard.press("Escape");
  await expect(page.getByTitle("Frame (F / A)")).toBeHidden();
  await page.setViewportSize({width:1050,height:800});
  await more.click();
  await page.getByRole("menuitem",{name:"Frame", exact:true}).click();
  expect(await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().activeTool)).toBe("frame");
});

test("binding conflicts and saved shortcuts", async ({page}) => {
  await command(page, "keyboard shortcuts");
  const dialog = page.getByRole("dialog",{name:"Keyboard shortcuts"});
  await dialog.getByText("Change",{exact:true}).first().click();
  await page.keyboard.press("Control+d");
  await expect(dialog.getByRole("alert")).toContainText("Duplicate");
  await page.keyboard.press("Control+Alt+u");
  await expect(dialog.getByText("Ctrl+Alt+U")).toBeVisible();
});

test("palette and contrast suggestion", async ({page}) => {
  await page.getByRole("button",{name:"Add fill",exact:true}).click();
  const picker = page.getByRole("dialog",{name:"fill color picker"});
  await picker.getByText("Save color",{exact:true}).click();
  await expect(picker.getByText("Remove color",{exact:true})).toBeVisible();
  await picker.getByLabel("Saved palette").selectOption({label:"Accents"});
  await expect(picker.getByText("Save color",{exact:true})).toBeVisible();
  await picker.getByLabel("Saved palette").selectOption({label:"Favorites"});
  await expect(picker.getByText("Remove color",{exact:true})).toBeVisible();
  await expect(picker.getByText("Recent colors",{exact:false}).first()).toBeVisible();
  await picker.getByText(/against page color/).click();
});

test("page zoom survives reload and panel scroll survives switching tabs", async ({page}) => {
  const inspector = page.locator("[data-inspector]");
  await inspector.evaluate(el => { el.scrollTop=120; });
  await page.getByRole("button",{name:"Prototype",exact:true}).first().click();
  await page.getByRole("button",{name:"Design",exact:true}).first().click();
  await expect.poll(() => inspector.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().setZoom(1.5));
  const canvas = page.getByLabel("Canvas workspace", {exact:true});
  const box = await canvas.boundingBox();
  await page.keyboard.press("h");
  await page.mouse.move(box.x + 100, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 142, box.y + 150, {steps:4});
  await page.mouse.up();
  const position = await page.locator(".konvajs-content").boundingBox();
  await page.reload();
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.keyboard.press("v");
  await expect.poll(() => page.evaluate(async () => (await import("/src/model/store.ts")).useEditorStore.getState().zoom)).toBe(1.5);
  await expect.poll(async () => Math.round((await page.locator(".konvajs-content").boundingBox()).x)).toBe(Math.round(position.x));
});
