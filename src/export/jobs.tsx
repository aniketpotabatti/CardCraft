import { create } from "zustand";
import { Button } from "../app/ui";

type Job = { message: string; controller?: AbortController; retry?: () => void };
export const useExportJob = create<Job>(()=>({message:""}));

export function ExportProgress() {
  const {message,controller,retry}=useExportJob();
  if(!message) return null;
  return <aside className="fixed bottom-8 right-4 z-40 flex items-center gap-2 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface)] p-3 text-xs shadow-lg">
    <span role="status">{message}</span>
    {controller ? <Button onClick={()=>controller.abort()}>Cancel export</Button> : <>
      {retry && <Button onClick={retry}>Retry export</Button>}
      <Button variant="ghost" onClick={()=>useExportJob.setState({message:"",retry:undefined})}>Dismiss</Button>
    </>}
  </aside>;
}
