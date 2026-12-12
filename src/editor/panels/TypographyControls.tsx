import { useState } from "react";
import { Star } from "lucide-react";
import { Button, Input } from "../../app/ui";
import { InspectorNumber } from "../../app/InspectorNumber";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { vectorPath } from "../../model/drawing";
import { layerName } from "../../model/names";
import { FONTS } from "../../model/presets";
import { activeSlide, useEditorStore } from "../../model/store";
import { formatRange, layoutText } from "../../model/typography";
import type { Slide, TextFormat, TextLayer } from "../../model/types";

const select = "min-w-0 w-full rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] p-1.5 text-xs";
const pairs: Record<string,string> = {
  "Playfair Display":"DM Sans", "DM Sans":"Playfair Display", "Inter":"Source Serif 4",
  "Source Serif 4":"Inter", "Space Grotesk":"Libre Baskerville", "Libre Baskerville":"Space Grotesk",
};

export function FontBrowser({layer}: {layer:TextLayer}) {
  const fonts = useEditorStore(s => s.loadedProjectFonts);
  const [query,setQuery] = useState("");
  const [favorites,setFavorites] = useState(() => readStoredJson<string[]>("typography:favorites",[]));
  const [recent,setRecent] = useState(() => readStoredJson<string[]>("typography:recent",[]));
  const families = [...FONTS.map(font => font.id), ...fonts];
  const missing = !families.includes(layer.fontFamily);
  const pairing = pairs[layer.fontFamily] ?? "DM Sans";
  const choose = (fontFamily:string) => {
    useEditorStore.getState().updateLayer(layer.id,{fontFamily});
    const next = [fontFamily,...recent.filter(item => item !== fontFamily)].slice(0,5);
    setRecent(next);
    writeStoredValue("typography:recent", JSON.stringify(next));
  };
  return <div className="grid gap-1 text-xs">
    {missing && <Button onClick={() => useEditorStore.getState().replaceFont(layer.fontFamily,"Inter")}>
      Replace missing {layer.fontFamily} with Inter across pages
    </Button>}
    <details>
      <summary className={select} style={{fontFamily:layer.fontFamily}}>{layer.fontFamily}</summary>
      <Input placeholder="Find a font" value={query} onChange={e => setQuery(e.target.value)}/>
      <div className="max-h-64 overflow-y-auto">
        {Object.entries({Favorites:favorites, Recent:recent, "All fonts":families}).map(([name,items]) => {
          const matches = items.filter(item => families.includes(item) && item.toLowerCase().includes(query.toLowerCase()));
          if (!matches.length) return null;
          return <div key={name}><p className="py-1 text-[10px] text-[var(--text-muted)]">{name}</p>
            {matches.map(item => <div key={item} className="flex items-center gap-1 hover:bg-[var(--bg-surface-elevated)]">
              <button className="min-w-0 flex-1 truncate py-1 text-left" style={{fontFamily:item}} onClick={() => choose(item)}>{item}</button>
              <button title={"Favorite " + item} aria-pressed={favorites.includes(item)} onClick={() => {
                const next = favorites.includes(item) ? favorites.filter(font => font !== item) : [...favorites,item];
                setFavorites(next);
                writeStoredValue("typography:favorites", JSON.stringify(next));
              }}><Star size={14} fill={favorites.includes(item) ? "currentColor" : "none"}/></button>
            </div>)}
          </div>;
        })}
      </div>
    </details>
    <button className="text-left text-[11px] text-[var(--text-muted)]" title="Apply suggested companion font" onClick={() => choose(pairing)}>
      Pairs with <span style={{fontFamily:pairing}}>{pairing}</span>
    </button>
  </div>;
}

export function TypographyControls({layer,slide}: {layer:TextLayer; slide:Slide}) {
  const styles = useEditorStore(s => s.project.typography);
  const [range,setRange] = useState([0,0]);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const patch = (change:Partial<TextLayer>) => useEditorStore.getState().updateLayer(layer.id,change,slide.id);
  const [start,end] = range;
  const selected = end > start && end <= layer.text.length;
  const format = (change?:TextFormat) => patch({spans:formatRange(layer.spans,start,end,change)});
  const span = layer.spans?.find(item => item.start <= start && item.end > start);
  const paths = slide.layers.flatMap(item => {
    if (item.type !== "shape" || item.isFrame || item.glyphs) return [];
    const d = vectorPath(item);
    return d && d.length <= 100000 ? [{id:item.id,name:layerName(item),d}] : [];
  });
  const layout = layoutText(layer);
  const outline = async () => {
    if ((layer.highlight || layer.spans?.some(span => span.color || span.highlight)) &&
      !window.confirm("Outlines use the layer fill and remove text highlights and inline colors. Continue?")) return;
    setBusy(true);
    setMessage("");
    try {
      const {outlineText} = await import("../../model/text-outlines");
      const store = useEditorStore.getState();
      const font = store.project.fonts?.find(item => item.family === layer.fontFamily);
      const result = await outlineText(layer,font && store.assets[font.assetId]?.url);
      const current = useEditorStore.getState();
      if (activeSlide(current)?.layers.find(item => item.id === layer.id) !== layer) throw new Error("The text changed. Try again.");
      current.updateLayer(layer.id, {type:"shape",shape:"rect",fill:layer.color,cornerRadius:0,
        name:layer.name || layer.text.slice(0,60), ...result});
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to outline this font.");
    } finally { setBusy(false); }
  };
  return <div className="grid min-w-0 gap-2 text-xs">
    <textarea aria-label="Rich text" className={select + " min-h-20 resize-y"} value={layer.text}
      placeholder="Enter text" maxLength={100000}
      onChange={event => patch({text:event.currentTarget.value})}
      onSelect={({currentTarget}) => setRange([currentTarget.selectionStart,currentTarget.selectionEnd])}/>
    {selected ? <div className="grid gap-2 rounded-md bg-[var(--bg-surface-elevated)] p-2">
      <span className="truncate">{layer.text.slice(start,end)}</span>
      <div className="grid grid-cols-2 gap-1">
        <label>Color <input type="color" aria-label="Selection color" value={span?.color ?? layer.color} onChange={e => format({color:e.target.value})}/></label>
        <label>Highlight <input type="color" aria-label="Selection highlight" value={span?.highlight ?? "#ffdc62"} onChange={e => format({highlight:e.target.value})}/></label>
      </div>
      <InspectorNumber label="Selection size" min={1} max={10000} value={span?.fontSize ?? layer.fontSize} onChange={fontSize => format({fontSize})}/>
      <InspectorNumber label="Selection weight" min={1} max={1000} value={span?.fontWeight ?? layer.fontWeight} onChange={fontWeight => format({fontWeight})}/>
      <Button onClick={() => format()}>Clear selection formatting</Button>
    </div> : <p className="text-[11px] text-[var(--text-muted)]">Select words above to change their size, weight, color or highlight.</p>}
    <div className="flex items-center justify-between">
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!layer.highlight} onChange={e => patch({highlight:e.target.checked ? "#ffdc62" : undefined})}/>Highlight</label>
      {layer.highlight && <input aria-label="Highlight color" type="color" value={layer.highlight} onChange={e => patch({highlight:e.target.value})}/>}
    </div>
    <select aria-label="List style" className={select} value={layer.list ?? ""} onChange={e => patch({list:(e.target.value || undefined) as TextLayer["list"]})}>
      <option value="">Paragraphs</option><option value="bullet">Bulleted list</option><option value="number">Numbered list</option>
    </select>
    <div className="grid grid-cols-2 gap-1">
      <InspectorNumber label="Gap" value={layer.paragraphGap ?? 0} min={0} max={10000} reset={0} onChange={paragraphGap => patch({paragraphGap})}/>
      <InspectorNumber label="Indent" value={layer.indent ?? 0} min={0} max={10000} reset={0} onChange={indent => patch({indent})}/>
    </div>
    <label className="flex items-center gap-2"><input type="checkbox" checked={!!layer.fitHeight}
      onChange={e => patch({fitHeight:e.target.checked ? Math.max(1,Math.round(Math.min(slide.height-layer.y,layer.fontSize*layer.lineHeight))) : undefined})}/>Auto-fit text</label>
    {layer.fitHeight && <>
      <InspectorNumber label="Max height" min={1} value={layer.fitHeight} onChange={fitHeight => patch({fitHeight})}/>
      <span>Rendered size {(layout.factor*layer.fontSize).toFixed(1)} px</span>
    </>}
    <InspectorNumber label="Curve" min={-100} max={100} reset={0} value={layer.curve ?? 0} onChange={curve => patch({curve,textPath:undefined})}/>
    {(paths.length > 0 || layer.textPath) && <select className={select} aria-label="Text path" value={layer.textPath ?? ""} onChange={event => patch({textPath:event.target.value || undefined,curve:0})}>
      <option value="">Straight baseline</option>
      {layer.textPath && !paths.some(item => item.d === layer.textPath) && <option value={layer.textPath}>Saved path</option>}
      {paths.map(item => <option key={item.id} value={item.d}>{item.name}</option>)}
    </select>}
    <details><summary className="cursor-pointer py-1">Project text styles</summary>
      <div className="grid gap-2">
        <select aria-label="Project text style" className={select} value={layer.styleName ?? ""} onChange={event => {
          const item = styles?.find(style => style.name === event.target.value);
          patch({...item?.style,styleName:item?.name});
        }}>
          <option value="">Independent</option>
          {styles?.map(item => <option key={item.name}>{item.name}</option>)}
        </select>
        <Button onClick={() => {
          const name = window.prompt("Name this project style",layer.styleName)?.trim().slice(0,80);
          if (!name) return;
          if (styles?.some(item => item.name === name) && !window.confirm("Update all unlocked text using this style?")) return;
          useEditorStore.getState().saveTextStyle(name,layer);
        }}>Save project style</Button>
      </div>
    </details>
    <Button disabled={busy || !layer.text.trim()} onClick={outline}>{busy ? "Outlining…" : "Convert to outlines"}</Button>
    {message && <p role="alert">{message}</p>}
  </div>;
}
