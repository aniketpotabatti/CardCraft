import {test, expect} from "@playwright/test";

test("workspace organization survives reload and trashed designs can be restored", async ({page}) => {
  await page.goto("/#/editor");
  await page.getByLabel("Project name").fill("Original poster");
  await page.getByTitle("Open saved projects").click();

  await page.getByTitle("Favorite", {exact:true}).click();
  await page.getByText("Custom size", {exact:true}).click();
  await page.getByLabel("Width (px)").fill("777");
  await page.getByText("Create blank project").click();
  await expect(page.getByLabel("Project name")).toHaveValue("777 \u00d7 1350");
  await page.goto("/");
  const workspace = page.getByRole("dialog", {name:"Your projects"});
  await workspace.getByText("Favorites", {exact:true}).click();
  await workspace.getByLabel("Delete Original poster").click();
  await workspace.getByText("Trash", {exact:true}).click();
  await workspace.getByText("Restore", {exact:true}).click();
  await workspace.getByText("Favorites", {exact:true}).click();
  await workspace.getByText("Open", {exact:true}).click();
  await expect(page.getByLabel("Project name")).toHaveValue("Original poster");
});

test("organize across folders, archive, transfer files and start from a template", async ({ page }) => {
  await page.goto("/#/editor");
  const home = page.getByTitle("Open saved projects");
  const dialog = page.getByRole("dialog", {name: "Your projects"});
  const name = page.getByLabel("Project name");
  await name.fill("Alpha");
  await home.click();
  await dialog.getByTitle("Duplicate").click();
  await expect(name).toHaveValue("Alpha copy");
  await name.fill("Beta");
  await home.click();
  for (const title of ["Alpha", "Beta"]) {
    page.once("dialog", prompt => prompt.accept(title + " folder"));
    await dialog.getByLabel("Folder for " + title, {exact:true}).selectOption("new");
    if (title === "Alpha") page.once("dialog", prompt => prompt.accept("Campaign"));
    await dialog.getByLabel("Collections for " + title).selectOption(title === "Alpha" ? "new" : "@Campaign");
  }
  await dialog.getByTitle("List view").click();
  await page.reload();
  await expect(dialog).toBeVisible();
  const cards = dialog.getByRole("article");
  await dialog.getByLabel("Collection", {exact:true}).selectOption("Campaign");
  await expect(cards).toHaveCount(2);
  await dialog.getByLabel("Folder", {exact:true}).selectOption("Alpha folder");
  await expect(cards).toHaveCount(1);
  await dialog.getByTitle("Pin", {exact:true}).click();
  await dialog.getByLabel("Folder", {exact:true}).selectOption("");
  await dialog.getByLabel("Sort projects").selectOption("Name");
  await expect(cards.first()).toContainText("Alpha");
  await dialog.getByPlaceholder("Search projects").fill("alp");
  await expect(cards).toHaveCount(1);
  const download = page.waitForEvent("download");
  await dialog.getByTitle("Export project file").click();
  const file = await (await download).path();
  await dialog.getByTitle("Archive", {exact:true}).click();
  await dialog.getByText("Archive", {exact:true}).click();
  await dialog.getByText("Restore").click();
  await dialog.getByText("Projects", {exact:true}).click();
  await dialog.getByLabel("Delete Alpha").click();
  await dialog.getByText("Trash", {exact:true}).click();
  page.once("dialog", prompt => prompt.accept());
  await dialog.getByTitle("Delete permanently").click();
  await expect(cards).toHaveCount(0);
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByText("Import", {exact:true}).click();
  await (await chooser).setFiles(file);
  await page.getByText("Import as copy", {exact:true}).click();
  await expect(name).toHaveValue(/Alpha/);
  await home.click();
  await dialog.getByText("Templates", {exact:true}).click();
  await dialog.locator("button:has(strong)").first().click();
  await expect(dialog).toBeHidden();
});
