import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { readStoredValue, writeStoredValue } from "./lib/safe-storage";
import { useAppearance } from "./app/appearance";
import { Landing } from "./app/Landing";

const Studio = lazy(() => import("./App"));
function initialRoute() {
  if (location.hash || new URLSearchParams(location.search).has("room")) return location.hash || "#/editor";
  const preference = readStoredValue("cardcraft:startup");
  if (preference) return "#/"+preference;
  return readStoredValue("cardcraft:visited") || readStoredValue("cardcraft:home")==="true" ? "#/home" : "#/welcome";
}

export default function Entry() {
  const [route,setRoute] = useState(initialRoute);
  const theme = useAppearance();
  const welcome = route === "#/welcome";
  useLayoutEffect(()=>{
    document.documentElement.classList.toggle("dark",theme==="dark");
    document.documentElement.classList.toggle("light",theme==="light");
  },[theme]);
  useEffect(()=>{
    if (!location.hash && !new URLSearchParams(location.search).has("room")) history.replaceState(null,"",route);
    const change = () => setRoute(initialRoute());
    window.addEventListener("hashchange",change);
    return ()=>window.removeEventListener("hashchange",change);
  },[route]);
  useEffect(()=>{
    document.title = welcome ? "CardCraft — Open-source social design studio" : "CardCraft";
    if (!welcome && route.startsWith("#/")) writeStoredValue("cardcraft:visited","1");
  },[welcome,route]);
  return welcome ? <Landing/> : <Suspense fallback={<div role="status" className="grid min-h-svh place-items-center">Opening CardCraft…</div>}><Studio route={route}/></Suspense>;
}
