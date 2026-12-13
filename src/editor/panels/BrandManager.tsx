import { useState } from "react";
import { Button, Field, Input, Modal, NativeSelect } from "../../app/ui";
import { activeSlide, useEditorStore } from "../../model/store";
import { createImageLayer, duplicateSlide } from "../../model/document";
import { brandIssues, brandPage, replaceBrandColor } from "../../model/brand";
import { isProjectDocument, MAX_PROJECT_PAGES } from "../../model/validation";
import type { Project } from "../../model/types";

export function BrandManager() {
  const [open,setOpen]=useState(false);
  return <>
    <Button className="mt-2 w-full" onClick={()=>setOpen(true)}>Manage brand kits</Button>
    {open && <Modal open onOpenChange={setOpen} title="Brand kits"><BrandControls/></Modal>}
  </>;
}

function BrandControls() {
  const project=useEditorStore(s=>s.project);
  const page=useEditorStore(activeSlide) ?? project.slides[0];
  const assets=useEditorStore(s=>s.assets);
  const kits=useEditorStore(s=>s.savedBrandKits);
  const selected=useEditorStore(s=>s.selectedLayerIds);
  const locked=useEditorStore(s=>s.sharedBrandLocked);
  const update=useEditorStore(s=>s.updateBrand);
  const [message,setMessage]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("#3366ff");
  const kit=project.brand;
  const templates=kit.brandTemplates??[];
  const state=useEditorStore.getState();
  function commit(next:Project) {
    if (!isProjectDocument(next)) return setMessage("Invalid settings or project limit exceeded.");
    useEditorStore.setState({project:{...next,updatedAt:Date.now()}});
    setMessage("Project updated. Undo to revert.");
  }
  function edit(all:boolean) {
    commit({...project,slides:project.slides.map(p=>all||p.id===page.id?brandPage(p,kit):p)});
  }
  const issues=project.slides.flatMap((p,i)=>{
    const list=brandIssues(p,kit);
    return list.length?["Page "+(i+1)+": "+list.join(", ")]:[];
  });
  if (locked) return <p>Shared brand settings are locked.</p>;
  return <div className="grid gap-4 text-xs">
    <div className="flex gap-2">
      <NativeSelect aria-label="Load brand kit" value="" onChange={e=>{
        const brand=kits[Number(e.target.value)];
        if(brand) commit({...project,brand});
      }}>
        <option disabled value="">Load saved identity…</option>
        {kits.map((b,i)=><option key={i} value={i}>{b.name}</option>)}
      </NativeSelect>
      <Button disabled={!kit.name?.trim()} onClick={()=>{state.saveBrandKit(kit.name!);setMessage("Saved "+kit.name);}}>Save kit</Button>
      <Button variant="ghost" disabled={!kits.some(k=>k.name===kit.name)} onClick={()=>{
        if(kit.name && confirm("Delete saved kit "+kit.name+"?")) state.deleteBrandKit(kit.name);
      }}>Delete</Button>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <Field label="Identity"><Input maxLength={72} value={kit.name??""} onChange={e=>update({name:e.target.value})}/></Field>
      <Field label="Social handle"><Input maxLength={72} value={kit.handle??""} onChange={e=>update({handle:e.target.value})}/></Field>
      {(["primaryLogo","secondaryLogo"] as const).map(key=><div key={key}>
        <Field label={key==="primaryLogo"?"Primary logo":"Secondary logo"}>
          <NativeSelect value={kit[key]??""} onChange={e=>update({[key]:e.target.value||undefined})}>
            <option value="">Choose from Your media</option>
            {Object.entries(assets).filter(([,a])=>!a.isFont).map(([id,a])=><option key={id} value={id}>{a.name||id}</option>)}
          </NativeSelect>
        </Field>
        <Button variant="ghost" disabled={!kit[key]||!assets[kit[key]!]} onClick={()=>{
          const assetId=kit[key]!, asset=assets[assetId];
          const width=page.width*.18,height=Math.min(page.height*.3,width*(asset.height||1)/(asset.width||1));
          const logo=createImageLayer({assetId,width,height,x:page.width*.05,y:page.height*.05,
            locked:true,name:key==="primaryLogo"?"Primary logo":"Secondary logo",autoSizing:{absolute:true}});
          state.setCarouselPages(project.slides.map(p=>p.id===page.id?{...p,layers:[...p.layers,logo]}:p));
          setMessage("Locked logo added to this page.");
        }}>Insert locked logo</Button>
      </div>)}
      {(["headingFont","captionFont"] as const).map(key=><Field key={key} label={key==="headingFont"?"Headings":"Captions"}>
        <NativeSelect value={kit[key]??""} onChange={e=>update({[key]:e.target.value})}>
          <option value="">Body · {kit.defaultFont}</option>
          {["Inter","DM Sans","Space Grotesk","Playfair Display","Libre Baskerville","Instrument Serif","Source Serif 4","IBM Plex Sans"].map(f=><option key={f}>{f}</option>)}
        </NativeSelect>
      </Field>)}
      {(["margin","spacing"] as const).map(key=><Field key={key} label={key==="margin"?"Margin (px)":"Gap (px)"}>
        <Input type="number" min={0} max={1000} placeholder="Inherit" value={kit[key]??""}
          onChange={e=>update({[key]:e.target.value?Math.min(1000,Math.max(0,Number(e.target.value))):undefined})}/>
      </Field>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button onClick={()=>update({watermarkPreset:{...page.watermark}})}>{kit.watermarkPreset?"Update":"Capture"} page watermark</Button>
      {kit.watermarkPreset && <Button variant="ghost" onClick={()=>update({watermarkPreset:undefined})}>Clear preset</Button>}
      <Button disabled={!selected.length} onClick={()=>state.setCarouselPages(project.slides.map(p=>p.id===page.id?
        {...p,layers:p.layers.map(l=>selected.includes(l.id)?{...l,locked:true}:l)}:p))}>Lock selection</Button>
    </div>
    <details>
      <summary>Brand templates ({templates.length})</summary>
      <Button disabled={templates.length>=20} onClick={()=>update({brandTemplates:[...templates,duplicateSlide(page)]})}>Save current page as template</Button>
      {templates.map((p,i)=><div key={p.id} className="flex items-center gap-2">
        <span className="flex-1 truncate">{p.name||"Template "+(i+1)}</span>
        <Button disabled={project.slides.length>=MAX_PROJECT_PAGES} onClick={()=>state.appendGeneratedPages([duplicateSlide(p)])}>Add page</Button>
        <Button variant="ghost" onClick={()=>update({brandTemplates:templates.filter(t=>t!==p)})}>Remove</Button>
      </div>)}
    </details>
    <details><summary>Consistency · {issues.length} pages flagged</summary>
      <div className="max-h-36 overflow-auto">{issues.map(issue=><p key={issue}>{issue}</p>)}</div>
    </details>
    <div className="flex items-center gap-2">
      <NativeSelect aria-label="Original brand color" value={from} onChange={e=>setFrom(e.target.value)}>
        <option value="">Choose color</option>
        {kit.palette.map((c,i)=><option key={i}>{c}</option>)}
      </NativeSelect>
      <input type="color" aria-label="New brand color" value={to} onChange={e=>setTo(e.target.value)}/>
      <Button disabled={!kit.palette.includes(from)} onClick={()=>{commit(replaceBrandColor(project,from,to));setFrom("");}}>Replace across project</Button>
    </div>
    <p>Apply uses your first three palette colors for titles, other text and shapes. Locked layers are skipped.</p>
    <div className="flex gap-2"><Button onClick={()=>edit(false)}>Apply to page</Button>
      <Button variant="accent" onClick={()=>edit(true)}>Apply to all pages</Button></div>
    <p role="status">{message}</p>
  </div>;
}
