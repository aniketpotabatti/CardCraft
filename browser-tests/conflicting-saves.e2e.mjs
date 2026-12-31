import { expect, test } from "@playwright/test";

test("conflicting edits survive reload as separate projects", async ({ page, context }) => {
  await page.goto("/#/editor");
  const name = page.getByLabel("Project name");
  await name.fill("Base document");
  await name.press("Enter");
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/lib/idb.ts")).loadProjects())[0]?.name)).toBe("Base document");
  const other = await context.newPage();
  await other.goto("/#/editor");
  await expect(other.getByLabel("Project name")).toHaveValue("Base document");
  await name.fill("First tab");
  await name.press("Enter");
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/lib/idb.ts")).loadProjects())[0]?.name)).toBe("First tab");
  await other.getByLabel("Project name").fill("Second tab");
  await other.getByLabel("Project name").press("Enter");
  await expect(other.getByRole("button", { name: "Keep editing copy" })).toBeVisible();
  await other.reload();
  await expect(other.getByLabel("Project name")).toHaveValue("Second tab (recovered copy)");
  const names = await other.evaluate(async () => (await (await import("/src/lib/idb.ts")).loadProjects()).map(project => project.name));
  expect(names).toEqual(expect.arrayContaining(["First tab", "Second tab (recovered copy)"]));
});
