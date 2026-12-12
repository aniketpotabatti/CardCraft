import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { activeSlide, useEditorStore } from "../../model/store";
import { pageName } from "../../model/names";
import { readStoredValue, writeStoredValue } from "../../lib/safe-storage";
import { SlidePreview } from "./SlidePreview";

export function PrototypeInspector({ onPreview }: { onPreview: () => void }) {
  const slide = useEditorStore((s) => activeSlide(s));
  const project = useEditorStore((s) => s.project);
  const selectSlide = useEditorStore((s) => s.selectSlide);
  const [device, setDevice] = useState(() => readStoredValue("cardcraft:prototype-device") ?? "iPhone 15");
  const [model, setModel] = useState(() => readStoredValue("cardcraft:prototype-model") ?? "Black");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">(
    () => (readStoredValue("cardcraft:prototype-orientation") === "landscape" ? "landscape" : "portrait")
  );
  const [backdrop, setBackdrop] = useState(() => readStoredValue("cardcraft:prototype-backdrop") ?? "#000000");
  const [activeFlow, setActiveFlow] = useState(() => project.slides[0]?.id ?? "");

  useEffect(() => {
    writeStoredValue("cardcraft:prototype-device", device);
    writeStoredValue("cardcraft:prototype-model", model);
    writeStoredValue("cardcraft:prototype-orientation", orientation);
    writeStoredValue("cardcraft:prototype-backdrop", backdrop);
  }, [device, model, orientation, backdrop]);

  if (!slide) return null;

  const control =
    "h-8 min-w-0 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none focus:border-sky-500";

  const frameWidth = device === "iPad mini" ? 125 : device === "Desktop" ? 176 : 92;
  const frameHeight = device === "iPad mini" ? 170 : device === "Desktop" ? 115 : 184;
  const previewWidth = orientation === "portrait" ? frameWidth : frameHeight;
  const previewHeight = orientation === "portrait" ? frameHeight : frameWidth;
  const deviceFrame = model === "White" ? "border-zinc-300 bg-white" : model === "Natural" ? "border-amber-700/70 bg-stone-900" : "border-zinc-800 bg-zinc-950";
  const deviceRadius = device === "Desktop" ? "rounded-md" : "rounded-[22px]";
  const screenRadius = device === "Desktop" ? "rounded-[3px]" : "rounded-[17px]";
  const notchColor = model === "White" ? "bg-zinc-400" : model === "Natural" ? "bg-amber-950" : "bg-black";

  return (
    <div className="flex h-full flex-col overflow-y-auto text-[var(--text-secondary)]">
      <section className="grid gap-3 border-b border-[var(--border-base)] px-3 py-3">
        <h2 className="text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">Prototype settings</h2>
        <label className="grid grid-cols-[70px_1fr] items-center gap-2 text-[10px]">
          Device
          <select className={control} value={device} onChange={(event) => setDevice(event.target.value)}>
            <option>iPhone 15</option>
            <option>iPhone SE</option>
            <option>iPad mini</option>
            <option>Desktop</option>
          </select>
        </label>
        <label className="grid grid-cols-[70px_1fr] items-center gap-2 text-[10px]">
          Model
          <select className={control} value={model} onChange={(event) => setModel(event.target.value)}>
            <option>Black</option>
            <option>White</option>
            <option>Natural</option>
          </select>
        </label>
        <div className="grid grid-cols-[70px_1fr] items-center gap-2 text-[10px]">
          <span>Orientation</span>
          <div className="grid grid-cols-2 rounded-md bg-[var(--bg-surface-elevated)] p-0.5">
            {(["portrait", "landscape"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setOrientation(item)}
                aria-pressed={orientation === item}
                className={`grid h-7 place-items-center rounded ${
                  orientation === item ? "bg-[var(--bg-surface)] text-[var(--text-main)] shadow-sm" : "text-[var(--text-muted)]"
                }`}
              >
                <span className={`block rounded-sm border-2 border-current ${item === "portrait" ? "h-3.5 w-2.5" : "h-2.5 w-3.5"}`} />
              </button>
            ))}
          </div>
        </div>
        <label className="grid grid-cols-[70px_1fr] items-center gap-2 text-[10px]">
          Background
          <div className="flex h-8 items-center gap-2 rounded-md bg-[var(--bg-surface-elevated)] px-2">
            <input
              type="color"
              aria-label="Prototype background color"
              value={backdrop}
              onChange={(event) => setBackdrop(event.target.value)}
              className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <input
              aria-label="Prototype background hex"
              value={backdrop.replace(/^#/, "").toUpperCase()}
              maxLength={6}
              onChange={(event) => {
                const value = event.target.value.replace(/[^\da-f]/gi, "");
                if (value.length === 6) setBackdrop(`#${value}`);
              }}
              className="min-w-0 flex-1 bg-transparent text-[11px] uppercase text-[var(--text-main)] outline-none"
            />
          </div>
        </label>
        <div className="grid min-h-[200px] place-items-center rounded-lg p-3" style={{ backgroundColor: backdrop }}>
          <div className={`relative overflow-hidden ${deviceFrame} ${deviceRadius} border-[4px] shadow-xl`} style={{ width: previewWidth, height: previewHeight }}>
            <SlidePreview slide={slide} className={`size-full ${screenRadius}`} />
            {device !== "Desktop" && (
              <span
                className={`absolute left-1/2 top-1.5 h-1.5 -translate-x-1/2 rounded-full ${notchColor}`}
                style={{ width: orientation === "portrait" ? 24 : 10 }}
              />
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-1 px-3 py-3">
        <h2 className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">Flows</h2>
        {project.slides.map((item, index) => {
          const title = pageName(item, index);
          return (
            <div
              key={item.id}
              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition ${activeFlow === item.id ? "bg-[var(--bg-surface-elevated)]" : "hover:bg-[var(--bg-surface-elevated)]/50"}`}
            >
              <button
                type="button"
                onClick={() => setActiveFlow(item.id)}
                className="min-w-0 flex-1 truncate text-left text-xs text-[var(--text-secondary)]"
              >
                {title}
              </button>
              <button
                type="button"
                title={`Present ${title}`}
                aria-label={`Present ${title}`}
                onClick={() => {
                  setActiveFlow(item.id);
                  selectSlide(item.id);
                  onPreview();
                }}
                className="grid size-7 place-items-center rounded-md hover:bg-[var(--bg-input)]"
              >
                <Play className="size-3.5" />
              </button>
            </div>
          );
        })}
      </section>
    </div>
  );
}
