import { useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { Button, Field, Input, Modal } from "../../app/ui";
import { saveAsset } from "../../lib/idb";
import { FONTS } from "../../model/presets";
import { useEditorStore } from "../../model/store";

const fontTypes = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" } as const;

export function ProjectFontLoader() {
  const fonts = useEditorStore(state => state.project.fonts);
  const assets = useEditorStore(state => state.assets);
  const sources = JSON.stringify(fonts?.map(font => [font.family, assets[font.assetId]?.url]) ?? []);
  useEffect(() => {
    let disposed = false;
    const faces = new Set<FontFace>();
    useEditorStore.getState().setLoadedProjectFonts([]);
    for (const [family, url] of JSON.parse(sources) as [string, string | null][]) {
      if (!url) continue;
      const face = new FontFace(family, `url("${url}")`);
      document.fonts.add(face);
      faces.add(face);
      void face.load().then(() => {
        if (disposed) return;
        const state = useEditorStore.getState();
        state.setLoadedProjectFonts([...state.loadedProjectFonts, family]);
      }).catch(() => undefined);
    }
    return () => {
      disposed = true;
      faces.forEach(face => document.fonts.delete(face));
    };
  }, [sources]);
  return null;
}

export function ProjectFontsDialog({ close }: { close: () => void }) {
  const project = useEditorStore(state => state.project);
  const loaded = useEditorStore(state => state.loadedProjectFonts);
  const [family, setFamily] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = async () => {
    const name = family.trim();
    if (!file || !name || busy) return;
    const extension = file.name.split(".").at(-1)?.toLowerCase() as keyof typeof fontTypes;
    if (!Object.hasOwn(fontTypes, extension) || file.size > 20 * 1024 * 1024) {
      setError("Choose a WOFF2, WOFF, TTF, or OTF file under 20 MB.");
      return;
    }
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(name) ||
        [...FONTS.map(font => font.id), ...(project.fonts ?? []).map(font => font.family)].some(item => item.toLowerCase() === name.toLowerCase())) {
      setError("Enter a unique font family name using letters, numbers, spaces, or hyphens.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await new FontFace(name, await file.arrayBuffer()).load();
      if (useEditorStore.getState().project.id !== project.id) return;
      const id = nanoid();
      const blob = new Blob([file], { type: fontTypes[extension] });
      await saveAsset(id, blob);
      const state = useEditorStore.getState();
      if (state.project.id !== project.id) return;
      state.registerAsset(id, { url: URL.createObjectURL(blob), name: file.name, isFont: true });
      state.addProjectFont({ family: name, assetId: id });
      setFamily("");
      setFile(undefined);
      if (fileInput.current) fileInput.current.value = "";
    } catch {
      setError("The browser could not read or save this font.");
    } finally {
      setBusy(false);
    }
  };
  return <Modal open title="Project fonts" onOpenChange={open => { if (!open && !busy) close(); }}>
    <form key={project.id} className="grid gap-3" onSubmit={event => { event.preventDefault(); void upload(); }}>
      <Field label="Font family name"><Input value={family} maxLength={128} onChange={event => setFamily(event.target.value)} /></Field>
      <Field label="Font file"><input ref={fileInput} type="file" accept=".woff2,.woff,.ttf,.otf"
        onChange={event => setFile(event.target.files?.[0])} /></Field>
      {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
      {(project.fonts ?? []).map(font => <p key={font.assetId} className="text-xs">{font.family} · {loaded.includes(font.family) ? "Available" : "Unavailable or loading"}</p>)}
      <div className="flex justify-end gap-2"><Button type="button" onClick={close} disabled={busy}>Done</Button>
        <Button variant="accent" type="submit" disabled={busy || !file || !family.trim() || (project.fonts?.length ?? 0) >= 64}>Upload font</Button></div>
    </form>
  </Modal>;
}
