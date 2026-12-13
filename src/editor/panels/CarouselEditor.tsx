import { memo, useState } from "react";
import { Button, Field, Input, NativeSelect } from "../../app/ui";
import { exportCarousel } from "../../export/carousel";
import { createSlide } from "../../model/document";
import { readStyle, hasPageStyle, copyCarousel, flowText, movePages, panorama, spreadDesign, stylePage } from "../../model/carousel";
import { resizePageCopies } from "../../model/smart-resize";
import { useEditorStore } from "../../model/store";
import { STARTER_TEMPLATES } from "../../model/templates";
import type { Slide } from "../../model/types";
import { MAX_PROJECT_PAGES } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

type Props = {
  prepare:()=>Promise<(()=>void)|undefined>;
  preview:()=>void;
  close:()=>void;
  running:boolean;
  setRunning:(value:boolean)=>void;
};

export function CarouselEditor({prepare,preview,close,running,setRunning}:Props) {
  const project=useEditorStore(s=>s.project);
  const assets=useEditorStore(s=>s.assets);
  const active=useEditorStore(s=>s.selectedSlideId);
  const commit=useEditorStore(s=>s.setCarouselPages);
  const pages=project.slides;
  const base=pages.find(p=>p.id===active) ?? pages[0];
  const [ids,setIds]=useState<string[]>([]);
  const selected=pages.filter(p=>ids.includes(p.id));
  const [position,setPosition]=useState(1);
  const [style,setStyle]=useState(()=>readStyle(base));
  const [text,setText]=useState("");
  const [size,setSize]=useState(Math.max(1,Math.round(base.width*.05)));
  const [asset,setAsset]=useState("");
  const [source,setSource]=useState(base.id);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [zoom,setZoom]=useState(160);
  const [template,setTemplate]=useState("studio-notes");
  const [tab,setTab]=useState("Arrange");
  const media=Object.entries(assets).filter(([,a])=>!a.isFont && a.width && a.height);
  const last=pages.length-selected.length+1;

  function apply(build:()=>Slide[],notice:string) {
    setError(""); setMessage("");
    try {
      const next=build();
      if(next.length>MAX_PROJECT_PAGES) throw new Error("A project can contain up to "+MAX_PROJECT_PAGES+" pages.");
      commit(next);
      setMessage(notice);
    } catch(e) { setError(e instanceof Error?e.message:"Could not update pages."); }
  }
  function across(transform:(pages:Slide[])=>Slide[]) {
    apply(()=>{
      const first=pages.indexOf(selected[0]);
      if(selected.length<2 || selected.some((p,i)=>pages[first+i]!==p))
        throw new Error("Select two or more consecutive pages.");
      return [...pages.slice(0,first),...transform(selected),...pages.slice(first+selected.length)];
    },"Spread applied");
  }
  function addEnd(cover:boolean) {
    apply(()=>{
      const examples=STARTER_TEMPLATES.find(t=>t.id===template)!.createPages();
      const example=examples[cover?0:examples.length-1];
      const [page]=resizePageCopies(example,[{id:base.aspect,width:base.width,height:base.height,label:cover?"Cover":"Closing"}]);
      const styled=hasPageStyle(base)?stylePage(page,readStyle(base)):page;
      return cover?[styled,...pages]:[...pages,styled];
    },cover?"Cover added":"Closing page added");
  }
  async function pdf() {
    setRunning(true);setError("");setMessage("Preparing pages…");
    let restore;
    try {
      restore=await prepare();
      await exportCarousel(project.name,(i,total)=>setMessage("Rendering "+(i+1)+" of "+total));
      setMessage("PDF ready");
    } catch(e) {setMessage("");setError(e instanceof Error?e.message:"Export failed.");}
    finally {restore?.();setRunning(false);}
  }

  return <fieldset disabled={running} className="grid min-w-0 gap-4 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      <strong>{pages.length} pages</strong>
      <Button onClick={()=>apply(()=>{
        const blank={...createSlide(base.aspect),width:base.width,height:base.height,layers:[],watermark:{...base.watermark}};
        return [...pages,hasPageStyle(base)?stylePage(blank,readStyle(base)):blank];
      },"Blank page added")}>Add page</Button>
      <Button onClick={()=>setIds(pages.map(p=>p.id))}>Select all pages</Button>
      <Button onClick={()=>setIds([])}>Clear selection</Button>
      <label className="ml-auto flex items-center gap-2">Strip zoom
        <input type="range" min={60} max={320} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>
      </label>
    </div>
    <div className="flex min-w-0 items-start overflow-x-auto pb-2" aria-label="Carousel overview">
      {pages.map((p,i)=><div key={p.id} className="shrink-0" style={{width:zoom*p.width/p.height}}>
        <button className="relative block w-full overflow-hidden aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-sky-500"
          aria-label={"Select page "+(i+1)} aria-pressed={ids.includes(p.id)}
          onClick={()=>setIds(ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])}>
          <PageThumbnail page={p} height={zoom}/>
          {ids.includes(p.id) && <span className="absolute inset-0 border-2 border-sky-500"><span className="absolute left-0 top-0 bg-sky-600 px-1 text-white">✓</span></span>}
        </button>
        <button className="block w-full truncate px-1 py-2 hover:underline" title={"Edit "+p.name}
          onClick={()=>{useEditorStore.getState().selectSlide(p.id);close();}}>{i+1} · {p.name}</button>
      </div>)}
    </div>
    <div className="flex flex-wrap items-center gap-1">
      {["Arrange","Spread","Page style","Flow text","Templates"].map(name=>
        <Button key={name} variant={tab===name?"accent":"ghost"} onClick={()=>{setTab(name);setMessage("");setError("");}}>{name}</Button>)}
    </div>
    {tab==="Arrange" && <>
      <p>Select previews to move them together. Click a page name to edit it.</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="First position"><Input type="number" min={1} max={last} value={Math.min(position,last)} onChange={e=>setPosition(Number(e.target.value))}/></Field>
        <Button disabled={!selected.length || !Number.isInteger(position) || position<1} onClick={()=>apply(()=>movePages(pages,new Set(ids),Math.min(position,last)-1),"Pages moved")}>Move selected ({selected.length})</Button>
        <Button onClick={()=>apply(()=>[...pages,...copyCarousel(pages)],"Appended a copy of every page")}>Duplicate carousel</Button>
      </div>
    </>}
    {tab==="Spread" && <>
      <p>Select adjacent pages of equal height. A panorama replaces their backgrounds. Artwork goes beneath existing layers.</p>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <Field label="Image from media"><NativeSelect value={asset} onChange={e=>setAsset(e.target.value)}>
          <option value="">Choose an imported image</option>
          {media.map(([id,a])=><option key={id} value={id}>{a.name || id}</option>)}
        </NativeSelect></Field>
        <Button disabled={!asset} onClick={()=>across(group=>panorama(group,asset,assets[asset].width!,assets[asset].height!))}>Spread image</Button>
        <Field label="Artwork source"><NativeSelect value={source} onChange={e=>setSource(e.target.value)}>
          {pages.map((p,i)=><option key={p.id} value={p.id}>{i+1} · {p.name}</option>)}
        </NativeSelect></Field>
        <Button onClick={()=>across(group=>{
          if(ids.includes(source)) throw new Error("Choose a source outside the selected pages.");
          return spreadDesign(pages.find(p=>p.id===source)!,group);
        })}>Spread artwork</Button>
      </div>
    </>}
    {(tab==="Page style" || tab==="Flow text") && <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-4">
      {(["header","footer"] as const).map(key=><Field key={key} label={key==="header"?"Header":"Footer"}>
        <Input value={style[key]} maxLength={150} onChange={e=>setStyle({...style,[key]:e.target.value})}/>
      </Field>)}
      <Field label="Margin (px)"><Input type="number" min={0} value={style.margin} onChange={e=>setStyle({...style,margin:Number(e.target.value)})}/></Field>
      <Field label="Text color"><Input type="color" value={style.color} onChange={e=>setStyle({...style,color:e.target.value})}/></Field>
      <label className="col-span-2"><input type="checkbox" checked={style.numbers} onChange={e=>setStyle({...style,numbers:e.target.checked})}/> Automatic page numbers</label>
      {tab==="Page style" && <Button className="col-span-2" onClick={()=>apply(()=>pages.map(p=>stylePage(p,style)),"Updated shared text and margin guides")}>Apply to all pages</Button>}
    </div>}
    {tab==="Flow text" && <>
      <p>Append reading pages using the current background and dimensions. Existing pages stay intact.</p>
      <textarea aria-label="Long text" className="min-h-24 rounded-md bg-[var(--bg-input)] p-3" maxLength={100000} value={text} onChange={e=>setText(e.target.value)}/>
      <div className="flex items-end gap-2">
        <Field label="Body font size"><Input type="number" min={1} value={size} onChange={e=>setSize(Number(e.target.value))}/></Field>
        <Button disabled={!text.trim()} onClick={()=>apply(()=>[...pages,...flowText(base,text,style,size,MAX_PROJECT_PAGES-pages.length)],"Reading pages added")}>Continue across pages</Button>
      </div>
    </>}
    {tab==="Templates" && <div className="flex flex-wrap items-end gap-2">
      <Field label="Template set"><NativeSelect value={template} onChange={e=>setTemplate(e.target.value)}>
        {STARTER_TEMPLATES.filter(t=>t.category==="Carousel").map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
      </NativeSelect></Field>
      <Button onClick={()=>addEnd(true)}>Insert cover</Button><Button onClick={()=>addEnd(false)}>Append closing page</Button>
    </div>}
    {error && <p role="alert" className="text-rose-500">{error}</p>}
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-base)] pt-3">
      <span role="status" className="mr-auto">{message || "Changes apply immediately. Undo in the editor."}</span>
      <Button onClick={preview}>Mobile preview</Button><Button variant="accent" onClick={pdf}>Export carousel PDF</Button>
    </div>
  </fieldset>;
}

const PageThumbnail = memo(function PageThumbnail({page, height}: {page: Slide; height: number}) {
  return <SlidePreview slide={page} review className="pointer-events-none !rounded-none" style={{height}}/>;
});
