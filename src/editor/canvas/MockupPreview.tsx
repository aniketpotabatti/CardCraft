import { Bookmark, Heart, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { readStoredValue } from "../../lib/safe-storage";
import { activeSlide, useEditorStore } from "../../model/store";

export type MockupKind = "feed" | "story" | "device";

const devices: Record<string, [number, number]> = {
  "iPhone 15": [360, 780], "iPhone SE": [320, 568], "iPad mini": [488, 680], Desktop: [760, 475],
};

export function MockupPreview({ kind, zoom, crop, children }: { kind: MockupKind; zoom: number; crop?: number; children: ReactNode }) {
  const slide = useEditorStore(activeSlide);
  const project = useEditorStore(state => state.project);
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [device] = useState(() => readStoredValue("cardcraft:prototype-device") ?? "iPhone 15");
  const [finish] = useState(() => readStoredValue("cardcraft:prototype-model") ?? "Black");
  const [landscape] = useState(() => readStoredValue("cardcraft:prototype-orientation") === "landscape");
  const [backdrop] = useState(() => readStoredValue("cardcraft:prototype-backdrop") ?? "#161821");
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  }, [kind, zoom, size.width, size.height, slide?.id]);
  if (!slide) return null;

  const index = project.slides.findIndex(page => page.id === slide.id);
  const handle = (slide.watermark.socialHandle?.trim() || project.brand.handle?.trim() || "yourbrand").replace(/^@/, "");
  const brand = slide.watermark.brandName?.trim() || project.brand.name?.trim() || handle;
  const [deviceWidth, deviceHeight] = devices[device] ?? devices["iPhone 15"];
  const [width, height] = kind === "feed" ? [380, 380 / (crop ?? slide.width / slide.height) + 100] : kind === "story" ? [338, 601]
    : landscape ? [deviceHeight, deviceWidth] : [deviceWidth, deviceHeight];
  const fit = Math.min(1, Math.max(1, size.width - 32) / width, Math.max(1, size.height - 32) / height);
  const shell = finish === "White" ? "border-[#c9cbd0]" : finish === "Natural" ? "border-[#9d8c76]" : "border-[#252730]";

  return <div ref={viewport} aria-label={kind + " preview viewport"} tabIndex={0}
    className="h-full overflow-auto overscroll-contain [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-500"
    style={{ background: kind === "device" ? backdrop : kind === "story" ? "#252735" : "#d9dce5" }}>
    <div className="grid min-h-full w-max min-w-full place-items-center p-4">
      <div data-preview-capture style={{ width, height, zoom: fit * zoom }}>
        {kind === "feed" ? <article aria-label="Social feed mockup" className="grid h-full grid-rows-[55px_minmax(0,1fr)_45px] overflow-hidden rounded-xl border border-black/10 bg-white text-[#24262c] shadow-xl">
          <header className="flex items-center gap-2.5 px-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[#e4e8fd] text-xs font-bold text-[#2c43a0]">{brand.charAt(0).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-xs font-semibold">{brand}</p><p className="truncate text-[10px] text-zinc-500">@{handle}</p></div>
          </header>
          <div className="min-h-0 bg-[#edf0f6]">{children}</div>
          <div className="flex items-center gap-3 px-3" aria-hidden="true"><Heart size={18} /><MessageCircle size={18} /><Send size={18} />
            {project.slides.length > 1 && <span className="ml-auto rounded-full bg-[#edf0f9] px-2 py-1 text-[10px] tabular-nums">{index + 1}/{project.slides.length}</span>}
            <Bookmark size={17} className="ml-auto" /></div>
        </article> : kind === "story" ? <div aria-label="Story mockup" className="relative h-full overflow-hidden rounded-3xl border border-white/15 bg-[#111218] shadow-2xl">
          <div className="absolute inset-x-0 bottom-12 top-12">{children}</div>
          <div className="pointer-events-none absolute inset-x-0 top-0 grid gap-2 bg-[#111218]/90 px-4 py-3 text-white">
            <div className="h-1 overflow-hidden rounded-full bg-white/30"><div className="h-full rounded-full bg-white" style={{ width: ((index + 1) / project.slides.length * 100) + "%" }} /></div>
            <span className="truncate text-xs font-medium">@{handle}</span>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-4 bottom-2 flex h-8 items-center rounded-full border border-white/45 px-3 text-[10px] text-white">
            Reply to story <Heart size={14} className="ml-auto" />
          </div>
        </div> : <div aria-label={device + " device preview"} className={"grid h-full grid-rows-[30px_minmax(0,1fr)] overflow-hidden border-[8px] bg-[#f3f4f8] shadow-2xl " + shell + (device === "Desktop" ? " rounded-xl" : " rounded-[2rem]")}>
          <div className="flex items-center justify-between px-4 text-[10px] font-semibold text-[#2b2d37]">
            <span>{device}</span><span>{landscape ? "Landscape" : "Portrait"}</span>
          </div>
          <div className="min-h-0 bg-[#e6e8f0]">{children}</div>
        </div>}
      </div>
    </div>
  </div>;
}
