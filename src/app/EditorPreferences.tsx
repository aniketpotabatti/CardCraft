import { create } from "zustand";
import { readStoredJson, writeStoredValue } from "../lib/safe-storage";
import { Modal } from "./ui";

export const units = { px: 1, in: 96, mm: 96 / 25.4 };
type Settings = { unit: keyof typeof units; strength: number; hidden: string[] };
const key = "cardcraft:editor-settings";
const saved = readStoredJson<Partial<Settings>>(key, {}) ?? {};
export const usePreferences = create<Settings>(() => ({
  unit: saved.unit && Object.hasOwn(units, saved.unit) ? saved.unit : "px",
  strength: [2, 4, 8, 12, 16].includes(saved.strength ?? 0) ? saved.strength! : 8,
  hidden: Array.isArray(saved.hidden) ? saved.hidden : [],
}));
usePreferences.subscribe(value => writeStoredValue(key, JSON.stringify(value)));

export function EditorPreferences({ close }: { close: () => void }) {
  const { unit, strength } = usePreferences();
  return <Modal title="Editor preferences" open onOpenChange={open => { if (!open) close(); }}>
    <div className="grid gap-4 text-xs">
      <label className="flex items-center justify-between">Default units
        <select className="rounded bg-[var(--bg-input)] p-2" value={unit}
          onChange={e => usePreferences.setState({ unit: e.target.value as Settings["unit"] })}>
          <option value="px">Pixels</option><option value="mm">Millimeters</option><option value="in">Inches</option>
        </select>
      </label>
      <p>Position and size fields use 96 pixels per inch. The document stays in pixels.</p>
      <label className="flex items-center justify-between">Snapping strength
        <select className="rounded bg-[var(--bg-input)] p-2" value={strength}
          onChange={e => usePreferences.setState({ strength: Number(e.target.value) })}>
          {[2, 4, 8, 12, 16].map(n => <option key={n} value={n}>{n} px</option>)}
        </select>
      </label>
    </div>
  </Modal>;
}
