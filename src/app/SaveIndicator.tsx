import { useEffect, useState } from "react";
import { useEditorStore } from "../model/store";
import { checkpoints, dismiss, drafts, type Recovery } from "../lib/recovery";
import { Button, Modal } from "./ui";

export function SaveIndicator({openCopy}:{openCopy:(id:string)=>void}) {
  const project=useEditorStore(s=>s.project);
  const status=useEditorStore(s=>s.saveStatus);
  const hydrated=useEditorStore(s=>s.hydrated);
  const error=useEditorStore(s=>s.saveError);
  const synced=useEditorStore(s=>s.peersSynced);
  const [online,setOnline]=useState(navigator.onLine);
  const [capacity,setCapacity]=useState<StorageEstimate>();
  const [open,setOpen]=useState(false);
  const [items,setItems]=useState<Recovery[]>([]);
  const [pending,setPending]=useState(drafts);
  const [warning,setWarning]=useState("");
  useEffect(()=>{
    const network=()=>setOnline(navigator.onLine);
    const estimate=()=>navigator.storage?.estimate?.().then(setCapacity).catch(()=>{});
    const failed=()=>setWarning("Automatic checkpoint failed. Export a backup.");
    estimate();
    const interval=setInterval(estimate,30000);
    window.addEventListener("online",network);
    window.addEventListener("offline",network);
    window.addEventListener("cardcraft:backup-error",failed);
    return ()=>{
      clearInterval(interval);
      window.removeEventListener("online",network);
      window.removeEventListener("offline",network);
      window.removeEventListener("cardcraft:backup-error",failed);
    };
  },[]);
  useEffect(()=>{
    if(!open) return;
    let active=true;
    setItems([]);
    setPending(drafts());
    void checkpoints(project.id).then(list=>{if(active)setItems(list);})
      .catch(()=>setWarning("Could not read recovery checkpoints."));
    return ()=>{active=false;};
  },[open,project.id]);
  const {usage=0,quota=0}=capacity??{};
  const low=quota>0 && usage>=quota*.9;
  const label=!hydrated?"Restoring…":status==="saving"?"Saving…":status==="error"?"Save failed":
    online&&synced?"Synced":"Saved locally";
  function restore(item:Recovery) {
    const copy={...item.project,id:crypto.randomUUID(),updatedAt:Date.now(),
      name:item.project.name.slice(0,470)+" (recovered copy)"};
    useEditorStore.getState().replaceProject(copy);
    openCopy(copy.id);
    setOpen(false);
  }
  return <>
    <button type="button" disabled={!hydrated} onClick={()=>setOpen(true)} title="Save status and recovery"
      className={"text-[11px] px-1 "+(status==="error"?"text-rose-500":low||warning||pending.length?"text-amber-600":"text-[var(--text-muted)]")}>
      <span role="status">{!online && "Offline · "}{label}{low && " · Low storage"}{pending.length>0 && " · Recover drafts"}{warning && " · Backup warning"}</span>
    </button>
    {status==="error" && <Button variant="ghost" onClick={()=>useEditorStore.getState().persist()}>Retry save</Button>}
    <Modal open={open} onOpenChange={setOpen} title="Save status and recovery">
      <div className="grid gap-3 text-xs">
        <p>{label} · {online ? synced?"Connected to peer sync":"This browser only":"Offline editing"}</p>
        {status==="error" && <p role="alert">{error}</p>}
        {quota>0 && <><progress className="w-full" value={usage} max={quota}/>
          <p>{(usage/1048576).toFixed(1)} MB used of approximately {Math.round(quota/1048576)} MB</p></>}
        {low && <p role="alert">Storage is nearly full. Export a project backup and free space before adding media.</p>}
        {warning && <p role="alert">{warning}</p>}
        <h3 className="font-semibold">Recovery copies</h3>
        <p>Restore opens a separate project. Drafts may belong to another open tab. Checkpoints reuse local media.</p>
        {!pending.length && !items.length && <p>No recovery copies yet.</p>}
        {[...pending,...items].map(item=><div key={item.key??item.time} className="flex items-center gap-2 border-t border-[var(--border-base)] pt-2">
          <span className="min-w-0 flex-1 break-words">{item.key?"Draft":"Checkpoint"} · {item.project.name}<br/>{new Date(item.time).toLocaleString()}</span>
          <Button disabled={status!=="saved"} onClick={()=>restore(item)}>Restore copy</Button>
          {item.key && <Button variant="ghost" onClick={()=>{
            if(confirm("Discard this temporary recovery draft?")) {dismiss(item);setPending(drafts());}
          }}>Discard</Button>}
        </div>)}
        <Button onClick={()=>setOpen(false)}>Done</Button>
      </div>
    </Modal>
  </>;
}
