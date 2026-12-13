import { nanoid } from "nanoid";
import { linkedRoot, updateComponentInstance } from "./linked-components";
import { applySlideAutoLayout } from "./responsive-layout";
import { isProjectDocument } from "./validation";
import type { LinkedComponent, Project } from "./types";

export function publishLibrary(project:Project):Project {
  const components = project.components?.map(item=>item.publishedBy && item.publishedBy!==project.id ? item :
    {...item,publishedBy:project.id,revision:item.revision ?? nanoid()});
  return {...project,components,updatedAt:Date.now()};
}

export function libraryUpdates(project:Project,source:Project) {
  return (source.components ?? []).filter(item=>item.publishedBy===source.id && item.revision &&
    project.components?.find(c=>c.id===item.id)?.revision!==item.revision);
}

// Import a reviewed set of versions in one document transaction. Never mutate the publisher.
export function acceptLibrary(project:Project,source:Project):Project {
  if (project.id===source.id || !isProjectDocument(source)) throw new Error("Choose another valid project.");
  const incoming = libraryUpdates(project,source);
  if (!incoming.length) return project;
  const components = new Map(project.components?.map(c=>[c.id,c]));
  const changes = new Map<string,LinkedComponent>();
  for (const component of incoming) {
    const previous = components.get(component.id);
    if (previous && previous.publishedBy!==source.id) throw new Error("A local component has the same ID. Keep the local copy or import into another project.");
    changes.set(component.id,component);
    components.set(component.id,{...structuredClone(component),mainId:undefined});
  }
  for (const component of incoming) for (const variant of component.variants) for (const layer of variant.layers) {
    const link = linkedRoot(layer)?.componentLink;
    if (link && !components.get(link.id)?.variants.some(v=>v.id===link.variantId))
      throw new Error("Import the library for the nested component first.");
  }
  const slides = project.slides.map(page=>{
    let next = page;
    for (const original of page.layers) {
      const root = linkedRoot(next.layers.find(l=>l.id===original.id));
      const link = root?.componentLink;
      if (!root || !link || !changes.has(link.id)) continue;
      const before = project.components?.find(c=>c.id===link.id)?.variants.find(v=>v.id===link.variantId);
      const after = changes.get(link.id)?.variants.find(v=>v.id===link.variantId);
      if (!before || !after) throw new Error("A variant used by this project is missing.");
      next = updateComponentInstance(next,root,before,after);
    }
    return next===page ? page : applySlideAutoLayout(next);
  });
  const result = {...project,slides,components:[...components.values()],updatedAt:Date.now()};
  if (!isProjectDocument(result)) throw new Error("This update exceeds the project or page limits.");
  return result;
}
