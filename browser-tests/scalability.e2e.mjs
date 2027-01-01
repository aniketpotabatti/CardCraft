import { test,expect } from "@playwright/test";

test("100 pages and 1000 layers: board and editor timings",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  const metrics=await page.evaluate(async()=>{
    const startup=performance.now();
    const {useEditorStore:store}=await import("/src/model/store.ts");
    const {createSlide,createTextLayer}=await import("/src/model/document.ts");
    const slides=Array.from({length:100},(_,i)=>{
      const slide=createSlide();
      slide.name="Benchmark "+i;
      slide.layers=Array.from({length:10},(_,n)=>createTextLayer({text:"Title "+n,x:80,y:100*n,width:800,fontSize:40}));
      return slide;
    });
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const start=performance.now();
    store.getState().replaceProject({...store.getState().project,slides});
    await frame(); await frame();
    const boardMs=performance.now()-start;
    const board=document.querySelector('[aria-label="Infinite canvas"]');
    if(!board) throw Error("Board unavailable");
    await frame();
    const mounted=board.querySelectorAll("article svg").length;
    const begin=performance.now();
    for(let i=0;i<30;i++){
      board.dispatchEvent(new WheelEvent("wheel",{deltaX:3,deltaY:2,bubbles:true,cancelable:true}));
      await frame();
    }
    return {startup,boardMs,mounted,fps:30000/(performance.now()-begin)};
  });
  console.log(metrics);
  await expect(page.locator('[aria-label="Infinite canvas"] article')).toHaveCount(100);
});
test("dense layer list reveals both ends without mounting all rows", async ({ page }) => {
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  const ids = await page.evaluate(async () => {
    const { useEditorStore } = await import("/src/model/store.ts");
    const { createTextLayer } = await import("/src/model/document.ts");
    const layers = Array.from({ length: 1000 }, (_, i) => createTextLayer({ text: "Row " + i, x: (i % 20) * 50, y: Math.floor(i / 20) * 25, width: 48, fontSize: 10 }));
    useEditorStore.getState().updateSlide({ layers });
    return [layers[0].id, layers[999].id];
  });
  for (const id of ids) {
    await page.evaluate(async id => {
      const { useEditorStore } = await import("/src/model/store.ts");
      useEditorStore.getState().selectLayer(id);
    }, id);
    await expect(page.locator('[data-layer-row="' + id + '"][data-selected=true]')).toBeInViewport();
    expect(await page.locator("[data-layer-row]").count()).toBeLessThan(100);
  }
});
