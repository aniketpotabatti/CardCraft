import {test,expect} from "@playwright/test";

test.beforeEach(async ({page})=>{
  await page.goto("/#/editor");
  await page.getByText("Saved locally",{exact:true}).first().waitFor();
  await page.keyboard.press("v");
  await page.locator(".konvajs-content").waitFor();
});

test("nested stack grows with a three-line headline and moves the description, image and footer",async ({page})=>{
  const result=await page.evaluate(async ()=>{
    const {activeSlide,useEditorStore}=await import("/src/model/store.ts");
    const get=useEditorStore.getState;
    const layout={flow:"vertical",wrap:false,alignmentX:"start",alignmentY:"start",gap:10,paddingTop:8,paddingBottom:12,paddingLeft:20,paddingRight:30,gridColumns:2};
    const shape={type:"shape",shape:"rect",x:0,y:0,width:500,height:500,fill:"#ffffff",cornerRadius:0,rotation:0,isFrame:true,autoLayout:layout};
    get().updateSlide({layers:[]});
    get().addText("One");
    const headline={...activeSlide(get()).layers[0],id:"title",parentId:"inner",fontSize:20,lineHeight:1.5,autoSizing:{width:"fill"}};
    get().updateSlide({autoLayout:undefined,layers:[
      {...shape,id:"outer",autoSizing:{height:"hug"}},
      {...shape,id:"inner",parentId:"outer",autoSizing:{width:"fill",height:"hug"}},
      headline,{...headline,id:"description",text:"Description"},
      {id:"photo",type:"image",parentId:"outer",assetId:"empty",crop:{zoom:1,x:.5,y:.5},x:0,y:0,width:80,height:90,rotation:0,cornerRadius:0,opacity:1},
      {...headline,id:"footer",parentId:"outer",text:"Footer"},
      {...headline,id:"badge",parentId:"outer",x:9,y:7,autoSizing:{absolute:true}}
    ]});
    const snapshot=()=>Object.fromEntries(activeSlide(get()).layers.map(l=>[l.id,l]));
    const before=snapshot();
    get().updateLayer("title",{text:"One\nTwo\nThree"});
    get().selectLayer("inner");
    const after=snapshot();
    return {delta:["description","photo","footer","badge"].map(id=>after[id].y-before[id].y),
      growth:after.outer.height-before.outer.height,width:after.title.width};
  });
  expect(result).toEqual({delta:[60,60,60,0],growth:60,width:400});
  const handles = await page.evaluate(async ()=>{
    const stage=(await import("/src/editor/canvas/stage-ref.ts")).getStudioStage();
    const padding=stage.findOne(".layout-paddingLeft"), gap=stage.findOne(".layout-gap");
    padding.x(padding.x()+5);
    padding.fire("dragend");
    return !!gap;
  });
  expect(handles).toBe(true);
  await expect(page.getByLabel("Padding left",{exact:true})).toHaveValue("25");
  await expect(page.getByText("Automatic spacing",{exact:true})).toBeVisible();
  await expect(page.getByRole("combobox",{name:/width sizing/i})).toHaveValue("fill");
});

test("bounded fill, automatic spacing, wrap and grid",async ({page})=>{
  const values=await page.evaluate(async ()=>{
    const {applySlideAutoLayout:layout}=await import("/src/model/responsive-layout.ts");
    const settings={flow:"horizontal",wrap:false,gap:10,paddingTop:0,paddingBottom:0,paddingLeft:0,paddingRight:0,alignmentX:"start",alignmentY:"start",gridColumns:2};
    const run=(opts,sizes=[])=>layout({width:300,height:150,autoLayout:{...settings,...opts},layers:[0,1,2].map(i=>({type:"shape",id:String(i),width:110,height:30,x:0,y:0,autoSizing:sizes[i]}))}).layers;
    return [run({},[{width:"fill",maxWidth:50},{width:"fill"}]).map(l=>l.width),
      run({autoGap:true},[{maxWidth:20}])[2].x,run({wrap:true})[2].y,run({flow:"grid"})[1].x];
  });
  expect(values).toEqual([[50,120,110],190,40,155]);
});

test("moving a layer into a frame applies layout immediately and supports pinned absolute children",async ({page})=>{
  const positions=await page.evaluate(async ()=>{
    const {activeSlide,useEditorStore}=await import("/src/model/store.ts");
    const get=useEditorStore.getState;
    get().updateSlide({layers:[]});
    get().addShape("rect",{x:500,y:500,width:30,height:30});
    const child=get().selectedLayerIds[0];
    get().addFrame(10,10,200,200);
    const frame=get().selectedLayerIds[0];
    get().updateLayer(frame,{autoLayout:{flow:"horizontal",wrap:false,gap:10,paddingTop:5,paddingLeft:10,paddingRight:2,paddingBottom:2,gridColumns:2,alignmentX:"start",alignmentY:"start"}});
    get().reparentLayers([child],frame);
    const current=()=>activeSlide(get()).layers.find(l=>l.id===child);
    const x=current().x;
    get().updateLayer(child,{autoSizing:{absolute:true},constraints:{horizontal:"right",vertical:"top"}});
    get().updateLayer(frame,{width:260});
    return [x,current().x,current().y];
  });
  expect(positions).toEqual([20,80,15]);
});
