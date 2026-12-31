import { useEffect, useMemo, useRef, useState } from "react";
import { geminiText, readGeminiKey } from "../../ai/captionGen";
import { prepare, workflows, type Task, type Change } from "../../ai/workflows";
import { Button, Modal } from "../../app/ui";
import { useEditorStore } from "../../model/store";
import { SlidePreview } from "./SlidePreview";

export function DesignWorkflows({close}:{close:()=>void}) {
  const project=useEditorStore(s=>s.project);
  const active=useEditorStore(s=>s.selectedSlideId);
  const selected=useEditorStore(s=>s.selectedLayerIds);
  const [task,setTask]=useState<Task>("draft");
  const [brief,setBrief]=useState("");
  const [changes,setChanges]=useState<Change[]>([]);
  const [excluded,setExcluded]=useState(new Set<number>());
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState(0);
  const controller=useRef<AbortController | null>(null);
  const pages=project.slides;
  const current=Math.max(0,pages.findIndex(p=>p.id===active));
  const plan=useMemo(()=>prepare(task,pages,current,selected,brief),[task,pages,current,selected,brief]);
  const [pending,setPending]=useState(plan);
  const stale=pending!==plan;
  const input=plan.input.replaceAll(readGeminiKey() || "\u0000","[API key removed]");
  useEffect(()=>()=>controller.current?.abort(),[]);
  function discard() {
    setChanges([]);
    setExcluded(new Set());
    setError("");
    setFocus(0);
  }
  async function generate() {
    const key=readGeminiKey();
    if (!key) return setError("Use + in the assistant to enter your Gemini API key.");
    discard();
    setPending(plan);
    const request=new AbortController();
    controller.current=request;
    setBusy(true);
    const timeout=setTimeout(()=>request.abort("timeout"),90000);
    try {
      const raw=await geminiText(key,input,request.signal);
      request.signal.throwIfAborted();
      setChanges(plan.parse(raw));
    } catch(e) {
      setError(request.signal.aborted ? request.signal.reason==="timeout"?"Gemini timed out. Retry with a shorter brief.":"Cancelled."
        : e instanceof SyntaxError?"Gemini returned an unreadable response. Retry."
        : e instanceof Error?e.message:"Request failed. Try again.");
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  const preview=pages.slice();
  const accepted=changes.filter((change,i)=>change.apply&&!excluded.has(i));
  if (!stale) accepted.forEach(change=>change.apply?.(preview));
  const focused=changes[focus];
  const page=focused && focused.page>=pages.length
    ? preview[pages.length+accepted.indexOf(focused)] : preview[focused?.page ?? current];
  function apply() {
    const state=useEditorStore.getState();
    if (state.project!==project || stale) return setError("Project changed. Generate again.");
    try {
      state.setCarouselPages(preview);
      close();
    } catch(e) { setError(e instanceof Error?e.message:"Could not apply edits."); }
  }
  const required=["draft","article","translate"].includes(task);
  return <Modal open title="Gemini · Design workflows" onOpenChange={open=>{if(!open)close();}}>
    <div className="grid min-w-0 gap-3 text-xs">
      <select aria-label="Design workflow" className="rounded-md border border-[var(--border-base)] bg-[var(--bg-surface)] p-2"
        disabled={busy} value={task} onChange={e=>{discard();setTask(e.target.value as Task);setBrief("");}}>
        {Object.entries(workflows).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      {!changes.length ? <>
        <textarea aria-label="Workflow instructions" disabled={busy} className="min-h-24 rounded-md border border-[var(--border-base)] bg-transparent p-3"
          placeholder={task==="article"?"Paste the article…":task==="translate"?"Translate to…":task==="draft"?"Topic, audience and slide count…":"Optional instructions or image description…"}
          value={brief} onChange={e=>setBrief(e.target.value)}/>
        <p>Gemini receives your instructions{task==="translate"?" and editable text and layout across all pages":required?" only":" and relevant text and layout on this page"}. Images are not uploaded.</p>
        <details><summary className="cursor-pointer">Review exact prompt</summary>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all p-2">{input}</pre>
        </details>
        {!plan.available && <p>{task==="rewrite"?"Select unlocked text first.":task==="shorten"?"No overflowing editable text found.":"No eligible editable layers. Grouped and auto-positioned layers cannot be moved."}</p>}
        {busy?<Button onClick={()=>controller.current?.abort()}>Cancel request</Button>:
          <Button disabled={!plan.available || (required&&!brief.trim())} onClick={generate}>{error?"Retry":"Generate preview"}</Button>}
      </> : stale ? <Button onClick={discard}>Document changed · Start again</Button> : <>
        {page && focused.apply && (focused.page<pages.length || accepted.includes(focused)) &&
          <div className="mx-auto w-44"><SlidePreview slide={page} review/></div>}
        <div className="grid max-h-56 gap-1 overflow-auto">
          {changes.map((change,i)=><label key={i} className="flex items-start gap-2 rounded-md p-2 hover:bg-[var(--bg-surface-elevated)]">
            {change.apply && <input type="checkbox" checked={!excluded.has(i)} onChange={()=>{
              setFocus(i);
              const next=new Set(excluded);
              if(next.has(i)) next.delete(i); else next.add(i);
              setExcluded(next);
            }}/>}
            <span className="min-w-0 break-words">{change.label}</span>
            {change.apply && <button className="ml-auto underline" onClick={()=>setFocus(i)}>View</button>}
          </label>)}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={discard}>{focused.apply?"Reject":"Back"}</Button>
          {focused.apply && <Button disabled={!accepted.length} onClick={apply}>Apply selected ({accepted.length})</Button>}
        </div>
      </>}
      {error && <p role="alert">{error}</p>}
    </div>
  </Modal>;
}
