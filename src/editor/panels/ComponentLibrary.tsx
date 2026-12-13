import { useState } from "react";
import { Button } from "../../app/ui";
import { loadProjects } from "../../lib/idb";
import { acceptLibrary, libraryUpdates, publishLibrary } from "../../model/component-library";
import { useEditorStore } from "../../model/store";
import type { Project } from "../../model/types";

export function ComponentLibrary({project}:{project:Project}) {
  const [sources,setSources]=useState<Project[]>([]);
  const [message,setMessage]=useState("");
  const local=project.components?.filter(c=>!c.publishedBy || c.publishedBy===project.id) ?? [];
  async function refresh() {
    try {
      const projects=(await loadProjects()).filter(p=>p.id!==project.id && p.components?.some(c=>c.publishedBy===p.id));
      setSources(projects);
      setMessage(projects.length ? "" : "No other projects have published a library on this device.");
    } catch {setMessage("Unable to read local libraries. Try again.");}
  }
  return <div className="grid gap-1.5 text-xs">
    <strong>Local libraries</strong>
    {local.length>0 && <Button onClick={()=>{
      if (!window.confirm("Share all local linked components and future published changes with other projects on this device?")) return;
      useEditorStore.setState({project:publishLibrary(project)});
      setMessage("Library published. Other projects can review updates after this project saves.");
    }}>Publish library ({local.length})</Button>}
    <Button onClick={refresh}>Check for libraries</Button>
    {message && <p role="status">{message}</p>}
    {sources.map(source=>{
      const updates=libraryUpdates(project,source);
      return <div key={source.id} className="grid gap-1 rounded border border-[var(--border-base)] p-2">
        <strong>{source.name}</strong>
        {updates.length ? <>
          <p>{updates.map(c=>c.name).join(", ")}</p>
          <Button onClick={()=>{
            if (!window.confirm("Apply "+updates.length+" component updates from "+source.name+" across this project? Local overrides are retained.")) return;
            try {
              useEditorStore.setState({project:acceptLibrary(useEditorStore.getState().project,source)});
              setMessage("Library applied. Undo to restore the previous version.");
            } catch (error) {setMessage(error instanceof Error ? error.message : "Unable to apply library.");}
          }}>Apply updates</Button>
        </> : <span>Up to date</span>}
      </div>;
    })}
  </div>;
}
