import { create, type Font } from "fontkit";
import type { GlyphCommand, TextLayer } from "./types";
import { layoutText } from "./typography";

import font0 from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import font1 from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import font2 from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";
import font3 from "@fontsource/inter/files/inter-latin-600-normal.woff2?url";
import font4 from "@fontsource/inter/files/inter-latin-700-normal.woff2?url";
import font5 from "@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url";
import font6 from "@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff2?url";
import font7 from "@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url";
import font8 from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2?url";
import font9 from "@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2?url";
import font10 from "@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2?url";
import font11 from "@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2?url";
import font12 from "@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2?url";
import font13 from "@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2?url";
import font14 from "@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2?url";
import font15 from "@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url";
import font16 from "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2?url";
import font17 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2?url";
import font18 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2?url";
import font19 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2?url";
import font20 from "@fontsource/libre-baskerville/files/libre-baskerville-latin-400-normal.woff2?url";
import font21 from "@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff2?url";
const bundled: Record<string,string> = {
  "/inter-latin-wght-normal.woff2": font0,
  "/inter-latin-400-normal.woff2": font1,
  "/inter-latin-500-normal.woff2": font2,
  "/inter-latin-600-normal.woff2": font3,
  "/inter-latin-700-normal.woff2": font4,
  "/playfair-display-latin-400-normal.woff2": font5,
  "/playfair-display-latin-600-normal.woff2": font6,
  "/playfair-display-latin-700-normal.woff2": font7,
  "/source-serif-4-latin-400-normal.woff2": font8,
  "/source-serif-4-latin-600-normal.woff2": font9,
  "/dm-sans-latin-400-normal.woff2": font10,
  "/dm-sans-latin-500-normal.woff2": font11,
  "/dm-sans-latin-700-normal.woff2": font12,
  "/space-grotesk-latin-400-normal.woff2": font13,
  "/space-grotesk-latin-500-normal.woff2": font14,
  "/space-grotesk-latin-700-normal.woff2": font15,
  "/instrument-serif-latin-400-normal.woff2": font16,
  "/ibm-plex-sans-latin-400-normal.woff2": font17,
  "/ibm-plex-sans-latin-500-normal.woff2": font18,
  "/ibm-plex-sans-latin-600-normal.woff2": font19,
  "/libre-baskerville-latin-400-normal.woff2": font20,
  "/libre-baskerville-latin-700-normal.woff2": font21,
};

function source(family: string, weight: number) {
  const slug = family.toLowerCase().replaceAll(" ", "-");
  const variable = family === "Inter Variable";
  const candidates = Object.keys(bundled).filter(path => variable ? path.includes("inter-latin-wght-") : path.includes("/"+slug+"-latin-"));
  const distance = (path:string) => Math.abs(Number(path.split("-latin-")[1].split("-")[0])-weight);
  return bundled[candidates.sort((a,b) => distance(a)-distance(b))[0]];
}

export async function outlineText(layer: TextLayer, uploaded?: string) {
  const layout = layoutText(layer);
  const glyphs: GlyphCommand[] = [];
  const fonts = new Map<string, Font>();
  for (const run of layout.runs) {
    if (!run.text.trim()) continue;
    const url = uploaded || source(layer.fontFamily,run.weight);
    if (!url) throw new Error("Load the font before outlining this layer.");
    let font = fonts.get(url);
    if (!font) {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Unable to read the selected font.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const parsed = create(bytes as Parameters<typeof create>[0]);
      if (!("layout" in parsed)) throw new Error("Choose a single font face.");
      font = parsed;
      fonts.set(url, font);
    }
    if (font.variationAxes?.wght) font = font.getVariation({wght:run.weight});
    const shaped = font.layout(run.text);
    const scale = run.size / font.unitsPerEm;
    let advance = 0;
    const cosine = Math.cos(run.angle), sine = Math.sin(run.angle);
    for (const [index,glyph] of shaped.glyphs.entries()) {
      if (glyph.id === 0) throw new Error("The selected font lacks a glyph. Try a project font covering this text.");
      const pos = shaped.positions[index];
      for (const {command,args} of glyph.path.commands) {
        const op = {moveTo:"M", lineTo:"L", quadraticCurveTo:"Q", bezierCurveTo:"C", closePath:"Z"} as const;
        const coords: number[] = [];
        for (let i=0; i<args.length; i+=2) {
          const y = -(args[i+1]+pos.yOffset)*scale;
          const x = advance + (args[i]+pos.xOffset)*scale - (layer.italic ? .2*y : 0);
          coords.push((run.x + x*cosine - y*sine)/layer.width, (run.y + x*sine + y*cosine)/layout.height);
        }
        glyphs.push({op:op[command],coords});
        if (glyphs.length > 100000) throw new Error("Split this layer into smaller text blocks before outlining.");
      }
      advance += pos.xAdvance*scale + layer.letterSpacing;
    }
  }
  if (!glyphs.length) throw new Error("Enter visible text before outlining.");
  if (layout.height > 100000) throw new Error("This text is too tall to convert.");
  return {glyphs,height:Math.max(1,layout.height)};
}
