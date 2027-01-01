import {test, expect} from "@playwright/test";

test("landing, workspace and project routes", async ({page},info)=>{
  await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toContainText("Create once");
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)));
  for (const width of [1440,1024,768,390]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({path:info.outputPath(width+".png")});
  }
  await page.getByText("Try smart resize").click();
  await page.getByRole("button",{name:"Story",exact:true}).click();
  await expect(page.getByText(/1080 .* 1920 px/)).toBeVisible();
  await page.getByLabel("Appearance").selectOption("dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByText("Start designing").click();
  const home=page.getByRole("dialog",{name:"Your projects"});
  await expect(home).toBeVisible();
  await page.screenshot({path:info.outputPath("mobile-home.png")});
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:info.outputPath("home.png")});
  await home.getByRole("button",{name:/YouTube thumbnail/}).click();
  await expect(page.getByLabel("Project name")).toHaveValue("YouTube thumbnail");
  const url=page.url();
  await page.goBack();
  await expect(home).toBeVisible();
  await home.getByText("New project",{exact:true}).click();
  await expect(home).toBeHidden();
  await page.goto(url);
  await expect(page.getByLabel("Project name")).toHaveValue("YouTube thumbnail");
  await page.goto("/");
  await expect(home).toBeVisible();
  await home.getByText("Settings",{exact:true}).click();
  await home.getByLabel("On startup").selectOption("welcome");
  await page.goto("/");
  await expect(page.getByText("Start designing")).toBeVisible();
  await page.getByAltText("Fieldwork Results").click();
  await home.getByRole("button",{name:/Fieldwork Results/}).click();
  await expect(page.getByLabel("Project name")).toHaveValue("Fieldwork Results");
});

test("startup choices respect root visits and direct links", async ({page})=>{
  await page.goto("/#/settings");
  await page.getByLabel("On startup").selectOption("new");
  await page.goto("/?source=github");
  await expect(page).toHaveURL(/#\/editor\/.+/);
  await page.getByLabel("Project name").fill("Fresh canvas");
  await expect(page.getByText("Saved locally",{exact:true}).first()).toBeVisible();
  await page.getByTitle("Go to workspace").click();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await page.getByLabel("On startup").selectOption("editor");
  await page.goto("/");
  await expect(page.getByLabel("Project name")).toHaveValue("Fresh canvas");
  await page.goto("/#/welcome");
  await expect(page.getByText("Start designing")).toBeVisible();
});
