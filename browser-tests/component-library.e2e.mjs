import {test,expect} from "@playwright/test";
test.beforeEach(async ({page})=>{
  await page.goto("/#/editor");
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
  await page.evaluate(async ()=>{
    const {useEditorStore}=await import("/src/model/store.ts");
    const get=useEditorStore.getState;
    get().updateSlide({layers:[]});
    get().addText("Original");
    const text=get().selectedLayerIds[0];
    get().addShape("rect",{width:100,height:80,fill:"#123456"});
    get().groupLayers([text,get().selectedLayerIds[0]]);
    get().publishComponent(get().selectedLayerIds[0],"Banner");
    const c=get().project.components[0];
    get().insertLinkedComponent(c.id,c.variants[0].id);
  });
});

test("instance properties reset separately and detach without deleting content",async ({page})=>{
  const panel=page.locator("[data-inspector]");
  await panel.getByText("Instance properties",{exact:true}).click();
  await panel.getByLabel(/^Text property/).fill("Personal");
  const visible=panel.getByRole("checkbox",{name:/^Show /}).first();
  await visible.uncheck();
  await panel.getByText("Reset text",{exact:true}).click();
  await expect(panel.getByLabel(/^Text property/)).toHaveValue("Original");
  await expect(visible).not.toBeChecked();
  await expect(panel.getByText("Find instances (2)",{exact:true})).toBeVisible();
  await panel.getByText("Detach instance",{exact:true}).click();
  await expect(panel.getByText("Create linked component",{exact:true})).toBeVisible();
});

test("nested repeated parts stay distinct and swap cleanly",async ({page})=>{
  const result=await page.evaluate(async ()=>{
    const {useEditorStore,activeSlide}=await import("/src/model/store.ts");
    const get=useEditorStore.getState;
    const first=get().selectedLayerIds[0];
    const c=get().project.components[0];
    get().insertLinkedComponent(c.id,c.variants[0].id);
    get().groupLayers([first,get().selectedLayerIds[0]]);
    get().publishComponent(get().selectedLayerIds[0],"Double banner");
    const outer=get().project.components[1];
    const original=activeSlide(get()).layers.find(l=>l.parentId===c.mainId && l.type==="text");
    get().updateLayer(original.id,{text:"Updated inside"});
    get().publishComponent(c.mainId);
    get().insertLinkedComponent(outer.id,outer.variants[0].id);
    const id=get().selectedLayerIds[0];
    const layers=activeSlide(get()).layers;
    const children=layers.filter(l=>l.parentId===id && l.componentLink?.id===c.id);
    const counts=children.map(child=>layers.filter(l=>l.parentId===child.id).length);
    get().changeComponent(id,c.id);
    return [counts,children.map(child=>layers.find(l=>l.parentId===child.id && l.type==="text").text),new Set(layers.map(l=>l.id)).size===layers.length,
      activeSlide(get()).layers.filter(l=>l.parentId===id).length];
  });
  expect(result).toEqual([[2,2],["Updated inside","Updated inside"],true,2]);
});

test("a reviewed library revision propagates to another project and preserves local overrides",async ({page})=>{
  const result=await page.evaluate(async ()=>{
    const {useEditorStore,activeSlide}=await import("/src/model/store.ts");
    const {createProject}=await import("/src/model/document.ts");
    const {publishLibrary,acceptLibrary,libraryUpdates}=await import("/src/model/component-library.ts");
    const get=useEditorStore.getState;
    const source=publishLibrary(get().project);
    const c=source.components[0];
    get().replaceProject(acceptLibrary(createProject(),source));
    get().insertLinkedComponent(c.id,c.variants[0].id);
    const root=get().selectedLayerIds[0];
    const part=(project,type)=>project.slides[0].layers.find(l=>l.parentId===root && l.type===type);
    get().updateLayer(part(get().project,"text").id,{text:"Override"});
    const consumer=get().project;
    get().replaceProject(source);
    const shape=activeSlide(get()).layers.find(l=>l.parentId===c.mainId && l.type==="shape");
    get().updateLayer(shape.id,{fill:"#123abc"});
    get().publishComponent(c.mainId);
    const latest=get().project;
    const applied=acceptLibrary(consumer,latest);
    return [libraryUpdates(consumer,latest).length,part(consumer,"shape").fill,part(applied,"shape").fill,
      part(applied,"text").text,libraryUpdates(applied,latest).length];
  });
  expect(result).toEqual([1,"#123456","#123abc","Override",0]);
});

test("library approval is optional and import is undoable",async ({page})=>{
  await page.getByRole("navigation",{name:"Open workspace panel"}).getByRole("button",{name:"Assets",exact:true}).click();
  await page.getByRole("button",{name:"Components",exact:true}).click();
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Publish library (1)"}).click();
  await page.evaluate(async ()=>{
    const {saveProject}=await import("/src/lib/idb.ts");
    const {createProject}=await import("/src/model/document.ts");
    const {useEditorStore}=await import("/src/model/store.ts");
    await saveProject(useEditorStore.getState().project);
    useEditorStore.getState().replaceProject(createProject());
  });
  await page.getByText("Check for libraries",{exact:true}).click();
  const apply=page.getByRole("button",{name:"Apply updates"});
  page.once("dialog",d=>d.dismiss());
  await apply.click();
  await expect(apply).toBeVisible();
  page.once("dialog",d=>d.accept());
  await apply.click();
  const insert=page.getByRole("button",{name:/Insert Banner/});
  await expect(insert).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(insert).toHaveCount(0);
});

test("instance image properties swap assets and reset independently",async ({page})=>{
  await page.evaluate(async ()=>{
    const {useEditorStore}=await import("/src/model/store.ts");
    const get=useEditorStore.getState;
    get().updateSlide({layers:[]});
    get().registerAsset("first",{name:"First",url:"/page-fold.png"});
    get().registerAsset("other",{name:"Other",url:"/favicon.svg"});
    get().placeImage("first");
    const photo=get().selectedLayerIds[0];
    get().addText("Title");
    get().groupLayers([photo,get().selectedLayerIds[0]]);
    get().publishComponent(get().selectedLayerIds[0],"Photo");
    const component=get().project.components.at(-1);
    get().insertLinkedComponent(component.id,component.variants[0].id);
  });
  const panel=page.locator("[data-inspector]");
  await panel.getByText("Instance properties",{exact:true}).click();
  const image=panel.getByLabel(/^Image property/);
  await image.selectOption("other");
  await expect(image).toHaveValue("other");
  await panel.getByText("Reset image",{exact:true}).click();
  await expect(image).toHaveValue("first");
});
