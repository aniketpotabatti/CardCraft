import { get, update, del } from "idb-keyval";
import type { Project } from "../model/types";
import { isProjectDocument } from "../model/validation";

const prefix = "cardcraft:draft:";
const historyKey = (id:string) => "cardcraft:checkpoints:"+id;
const owner = Math.random().toString(36).slice(2);
const pending = new Map<string,Project>();
const lastBackup = new Map<string,number>();
export type Recovery = {project:Project; time:number; key?:string; revision?:string};

export function rememberPage(project:Project, page:string) {
  try { sessionStorage.setItem("cardcraft:page:"+project.id,page); } catch { /* optional */ }
}

export function previousPage(project:Project) {
  try {
    const id=sessionStorage.getItem("cardcraft:page:"+project.id);
    if(project.slides.some(p=>p.id===id)) return id!;
  } catch { /* optional */ }
  return project.slides[0].id;
}

// A separate key for each tab prevents concurrent edits overwriting the journal.
export function journal(project:Project) {
  pending.set(project.id,project);
  try {
    localStorage.setItem(prefix+owner+":"+project.id,JSON.stringify({project,time:Date.now()}));
    return true;
  } catch { return false; }
}

export function committed(project:Project) {
  if (pending.get(project.id)!==project) return;
  pending.delete(project.id);
  try { localStorage.removeItem(prefix+owner+":"+project.id); } catch { /* optional */ }
}

export function drafts():Recovery[] {
  const results:Recovery[]=[];
  try {
    for(const key of Object.keys(localStorage)) {
      if(!key.startsWith(prefix) || key.startsWith(prefix+owner+":")) continue;
      try {
        const revision=localStorage.getItem(key);
        if(!revision) continue;
        const item=JSON.parse(revision);
        if(isProjectDocument(item.project) && Number.isFinite(item.time))
          results.push({...item,key,revision});
      } catch { /* isolate corrupt entries */ }
    }
  } catch { /* storage unavailable */ }
  return results.sort((a,b)=>b.time-a.time);
}

export function dismiss(item:Recovery) {
  if(item.key && localStorage.getItem(item.key)===item.revision) localStorage.removeItem(item.key);
}

function valid(items:Recovery[]|undefined) {
  return Array.isArray(items)?items.filter(i=>i && Number.isFinite(i.time) && isProjectDocument(i.project)):[];
}
export async function checkpoints(id:string) {
  return valid(await get<Recovery[]>(historyKey(id)));
}
export const removeCheckpoints=(id:string)=>del(historyKey(id));

export async function checkpoint(project:Project) {
  const time=Date.now();
  if(time-(lastBackup.get(project.id)??0)<60000) return;
  lastBackup.set(project.id,time);
  await update<Recovery[]>(historyKey(project.id),items=>{
    const previous=valid(items);
    if(previous[0] && time-previous[0].time<60000) return previous;
    return [{project,time},...previous].slice(0,3);
  });
}
