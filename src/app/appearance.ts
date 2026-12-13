import { useSyncExternalStore } from "react";

import { readStoredValue, writeStoredValue } from "../lib/safe-storage";

const system = matchMedia("(prefers-color-scheme: dark)");
const key = "cardcraft:appearance";
const choices = ["system", "light", "dark"] as const;
type Appearance = typeof choices[number];
let mode = choices.find(item => item === readStoredValue(key)) ?? "system";
function subscribe(listener:()=>void) {
  system.addEventListener("change",listener);
  window.addEventListener("appearance",listener);
  return () => {
    system.removeEventListener("change",listener);
    window.removeEventListener("appearance",listener);
  };
}
export function chooseAppearance(next:Appearance) {
  mode=next;
  writeStoredValue(key,next);
  window.dispatchEvent(new Event("appearance"));
}
export function useAppearance() {
  return useSyncExternalStore(subscribe,()=>mode==="system" ? (system.matches ? "dark":"light") : mode);
}
export function useAppearanceMode() {
  return useSyncExternalStore(subscribe, () => mode);
}
