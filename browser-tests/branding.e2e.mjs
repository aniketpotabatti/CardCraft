import { expect, test } from "@playwright/test";

test("CardCraft brand fits the header and the tab uses the same mark", async ({page}, testInfo) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/#/editor");
  const brand = page.getByRole("img",{name:"CardCraft",exact:true});
  await expect(brand).toBeVisible();
  await brand.locator("img").evaluate(img => img.decode());
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href","/page-fold.png");
  const icon = page.locator('link[rel="icon"]');
  const url = new URL(await icon.getAttribute("href"),page.url());
  expect(url.pathname).toBe(await brand.locator("img").getAttribute("src"));
  for (const theme of ["light","dark"]) {
    await page.evaluate(async theme => {
      (await import("/src/model/store.ts")).useEditorStore.getState().setTheme(theme);
      await document.fonts.ready;
    },theme);
    await expect(page.locator("html")).toHaveClass(new RegExp(theme));
    await expect(brand.getByText("CardCraft")).toBeVisible();
    const bounds = await brand.boundingBox();
    expect(bounds.width).toBeLessThan(125);
    await page.screenshot({path:testInfo.outputPath(theme+".png"),clip:{x:0,y:0,width:265,height:48}});
  }
  await page.setViewportSize({width:1024,height:768});
  await expect(brand.getByText("CardCraft")).toBeHidden();
  await expect(brand.locator("img")).toBeVisible();
});
