import { useEffect, useState } from "react";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { luminance } from "../../model/luminance";
import { activeSlide, useEditorStore } from "../../model/store";

function read(key: string) {
  const values = readStoredJson<string[]>(key, []);
  return Array.isArray(values) ? values.filter(value => typeof value === "string" && luminance(value) !== null) : [];
}
const recentKey = "cardcraft:color-history";
const paletteKey = "cardcraft:saved-colors";

export function ColorShelf({ color, choose }: { color: string; choose: (hex: string) => void }) {
  const background = useEditorStore(state => activeSlide(state)?.background);
  const [slot, setSlot] = useState(paletteKey);
  const [palette, setPalette] = useState(() => read(paletteKey));
  const [history, setHistory] = useState(() => read(recentKey));
  const hex = color.toUpperCase();
  useEffect(() => {
    if (luminance(hex) == null) return;
    const timer = setTimeout(() => {
      const next = [hex, ...read(recentKey).filter(value => value !== hex)].slice(0, 8);
      setHistory(next);
      writeStoredValue(recentKey, JSON.stringify(next));
    }, 300);
    return () => clearTimeout(timer);
  }, [hex]);
  const light = background?.kind === "solid" ? luminance(background.color) : null;
  const black = light === null ? 0 : (light + 0.05) / 0.05;
  const white = light === null ? 0 : 1.05 / (light + 0.05);
  function swatches(values: string[]) {
    return <div className="flex flex-wrap gap-1">{values.map(value =>
      <button type="button" key={value} title={value} aria-label={"Apply " + value} style={{ backgroundColor: value }}
        className="size-5 rounded border border-[var(--border-strong)]" onClick={() => choose(value)} />)}</div>;
  }
  return <div className="grid gap-2 border-t border-[var(--border-base)] p-3 text-xs">
    <div className="flex justify-between">
      <select value={slot} aria-label="Saved palette" className="rounded bg-[var(--bg-input)] px-1"
        onChange={event => { setSlot(event.target.value); setPalette(read(event.target.value)); }}>
        <option value={paletteKey}>Favorites</option>
        <option value={paletteKey + ":brand"}>Brand</option>
        <option value={paletteKey + ":accents"}>Accents</option>
      </select>
      <button type="button" className="text-sky-500" onClick={() => {
        const next = palette.includes(hex) ? palette.filter(item => item !== hex) : [...palette, hex];
        setPalette(next);
        writeStoredValue(slot, JSON.stringify(next));
      }}>{palette.includes(hex) ? "Remove color" : "Save color"}</button>
    </div>
    {swatches(palette)}
    {history.length > 0 && <>Recent colors{swatches(history)}</>}
    {light !== null && <button type="button" className="text-left" onClick={() => choose(black > white ? "#000000" : "#FFFFFF")}>
      Use {black > white ? "black" : "white"} · {Math.max(black, white).toFixed(1)}:1 against page color
    </button>}
  </div>;
}
