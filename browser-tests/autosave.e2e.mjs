import { expect, test } from "@playwright/test";

test("an edit immediately before hiding is flushed and the last page survives reload", async ({page})=>{
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  const id=await page.evaluate(async()=>{
    const {useEditorStore:store}=await import("/src/model/store.ts");
    store.getState().addSlide();
    store.getState().setProjectName("Last moment");
    Object.defineProperty(document,"hidden",{configurable:true,value:true});
    document.dispatchEvent(new Event("visibilitychange"));
    return store.getState().selectedSlideId;
  });
  await page.reload();
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await expect(page.getByLabel("Project name")).toHaveValue("Last moment");
  expect(await page.evaluate(async()=>(await import("/src/model/store.ts")).useEditorStore.getState().selectedSlideId)).toBe(id);
});
