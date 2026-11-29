import { reflowSlots } from "./document";
import type { Project, Slide } from "./types";

export function applyDesignVariables(project: Project): Project {
  const variables = new Map(project.variables?.map(item => [item.id, item]));
  const mode = project.variableMode ?? "default";
  const paint = (item: { fills?: Slide["fills"] }, color: string) => {
    const index = item.fills?.findIndex(fill => fill.kind === "solid") ?? -1;
    return index < 0 ? item.fills : item.fills?.map((fill, i) => i === index ? { ...fill, color } : fill);
  };
  const slides = project.slides.map(page => {
    const fill = variables.get(page.fillVariableId ?? "");
    const spacing = variables.get(page.gapVariableId ?? "");
    const layers = page.layers.map(layer => {
      const variable = variables.get(layer.fillVariableId ?? "");
      if (variable?.kind !== "color" || layer.type === "image") return layer;
      const color = variable[mode];
      return { ...layer, ...(layer.type === "text" ? { color } : { fill: color }), fills: paint(layer, color) };
    });
    const next: Slide = { ...page, layers };
    if (fill?.kind === "color") {
      const color = fill[mode];
      next.background = { kind: "solid", color };
      next.fills = paint(page, color);
    }
    if (spacing?.kind === "spacing" && next.gap !== spacing[mode]) {
      next.gap = spacing[mode];
      return reflowSlots(next);
    }
    return next;
  });
  return { ...project, slides };
}
