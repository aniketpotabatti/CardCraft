import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { readStoredValue, writeStoredValue } from "../../lib/safe-storage";

const terms: Record<string, string> = {
  Canvas: "document project name snap safe guides appearance background color",
  Frame: "width height dimensions size aspect preset",
  Page: "background color gradient image visibility fill",
  Position: "x y width height dimensions size align rotation flip constraints proportions",
  Alignment: "position x y width height distribute spacing group mask order",
  Appearance: "opacity blend mode corner radius visibility isolation rotation",
  Typography: "font family weight size line height letter spacing alignment text italic uppercase contrast highlight bullet numbered list paragraph gap indent curve path outlines fit rich color project style favorite recent variable axis",
  Shape: "type points sides star polygon",
  Vector: "path pen pencil brush line arrow",
  Stroke: "weight width join cap endpoints dash line color vector",
  Fill: "color image gradient pattern paint",
  Effects: "shadow blur",
  "Auto Layout": "flow gap padding alignment",
  "Frame layout": "clip child gap padding grid columns presets",
  "Image Crop & Focus": "replace zoom focal point mask",
  "Image adjustments": "exposure contrast saturation temperature tint highlights shadows",
  Watermark: "brand social handle opacity",
  "Layout guides": "grid columns rows",
  "Prototype Link": "duration transition destination",
  "Slide Notes": "caption alt text",
  Export: "format scale png svg",
};

export function InspectorSection({title, query, children, trailing}: {
  title: string; query: string; children: ReactNode; trailing?: ReactNode;
}) {
  const name = title.split(" (")[0];
  const key = "cardcraft:inspector:" + name;
  const [collapsed, setCollapsed] = useState(() => readStoredValue(key) === "closed");
  const open = !collapsed || !!query;
  const searchable = (name + " " + (terms[name] ?? "")).toLowerCase();
  if (query && !query.split(/\s+/).every(word => searchable.includes(word))) return null;
  return <section className="shrink-0 border-b border-[var(--border-base)] px-3 py-2">
    <div className="inspector-section-heading flex items-center justify-between gap-1">
      <h2 className="min-w-0 flex-1 text-xs font-semibold">
        <button type="button" className="flex min-h-7 w-full items-center gap-1 text-left"
          aria-expanded={open} disabled={!!query} onClick={() => {
            writeStoredValue(key, collapsed ? "open" : "closed");
            setCollapsed(!collapsed);
          }}>
          <ChevronDown size={12} className={open ? "" : "-rotate-90"}/>{title}
        </button>
      </h2>
      {trailing && <div className="flex items-center" onClickCapture={() => {
        if (!open) { setCollapsed(false); writeStoredValue(key, "open"); }
      }}>{trailing}</div>}
    </div>
    {open && <div className="mt-2">{children}</div>}
  </section>;
}
