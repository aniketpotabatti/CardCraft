import { Monitor, Moon, Sun } from "lucide-react";
import { chooseAppearance, useAppearanceMode } from "./appearance";

export function AppearancePicker() {
  const current=useAppearanceMode();
  const Icon=current==="system"?Monitor:current==="light"?Sun:Moon;
  return <label className="relative inline-grid size-10 shrink-0 place-items-center rounded-full border border-current/20 focus-within:outline" title={"Appearance · "+current}>
    <Icon size={17}/>
    <select aria-label="Appearance" className="absolute inset-0 w-full cursor-pointer opacity-0" value={current}
      onChange={e=>chooseAppearance(e.target.value as typeof current)}>
      <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
    </select>
  </label>;
}
