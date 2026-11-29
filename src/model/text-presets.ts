import { nanoid } from "nanoid";
import { createTextLayer } from "./document";
import type { TextLayer } from "./types";

type TextLine = Pick<TextLayer, "text" | "fontFamily" | "fontSize" | "fontWeight"> &
  Partial<Pick<TextLayer, "letterSpacing" | "lineHeight" | "italic">>;

export type TextPreset = { id: string; name: string; lines: TextLine[] };

export const TEXT_PRESETS: TextPreset[] = [
  { id: "heading", name: "Heading", lines: [{ text: "Add a heading", fontFamily: "DM Sans", fontSize: 58, fontWeight: 700 }] },
  { id: "body", name: "Body text", lines: [{ text: "Add your body text here.", fontFamily: "Inter", fontSize: 33, fontWeight: 400 }] },
  { id: "editorial", name: "Editorial title", lines: [
    { text: "THE STUDIO JOURNAL", fontFamily: "Space Grotesk", fontSize: 20, fontWeight: 700, letterSpacing: 3 },
    { text: "A new perspective", fontFamily: "Instrument Serif", fontSize: 83, fontWeight: 400, lineHeight: 0.98 },
    { text: "A short introduction to set the scene.", fontFamily: "DM Sans", fontSize: 32, fontWeight: 400 },
  ] },
  { id: "product", name: "Product headline", lines: [
    { text: "Meet what’s next.", fontFamily: "Space Grotesk", fontSize: 71, fontWeight: 700, letterSpacing: -2 },
    { text: "One line about what makes it different.", fontFamily: "DM Sans", fontSize: 33, fontWeight: 500 },
  ] },
  { id: "quote", name: "Quote and attribution", lines: [
    { text: "“Good work starts with a better question.”", fontFamily: "Source Serif 4", fontSize: 52, fontWeight: 400, italic: true, lineHeight: 1.12 },
    { text: "NAME  /  ROLE", fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: 3 },
  ] },
  { id: "event", name: "Event title and details", lines: [
    { text: "OPEN STUDIO", fontFamily: "Space Grotesk", fontSize: 74, fontWeight: 700, letterSpacing: -3 },
    { text: "Friday, May 15  ·  7 PM", fontFamily: "DM Sans", fontSize: 33, fontWeight: 700 },
    { text: "Studio No. 4  /  RSVP online", fontFamily: "DM Sans", fontSize: 30, fontWeight: 400 },
  ] },
  { id: "stat", name: "Metric and explanation", lines: [
    { text: "+48%", fontFamily: "Space Grotesk", fontSize: 126, fontWeight: 700, lineHeight: 0.94, letterSpacing: -7 },
    { text: "Describe what changed and why it matters.", fontFamily: "DM Sans", fontSize: 33, fontWeight: 500 },
  ] },
  { id: "explainer", name: "Section heading and body", lines: [
    { text: "01   /   STEP ONE", fontFamily: "IBM Plex Sans", fontSize: 21, fontWeight: 600, letterSpacing: 3 },
    { text: "Start with the goal", fontFamily: "DM Sans", fontSize: 66, fontWeight: 700, letterSpacing: -2 },
    { text: "Give the reader one practical thing they can do next.", fontFamily: "Inter", fontSize: 31, fontWeight: 400 },
  ] },
];

export function textPresetLayers(preset: TextPreset, pageWidth: number, pageHeight: number, color: string): TextLayer[] {
  const scale = Math.min(pageWidth / 1080, pageHeight / 680, 1.5);
  const width = 820 * scale;
  const groupId = preset.lines.length > 1 ? nanoid() : undefined;
  let y = 0;
  return preset.lines.map(line => {
    const layer = createTextLayer({
      ...line, x: 0, y, width, color, groupId,
      fontSize: Math.max(1, line.fontSize * scale),
      letterSpacing: (line.letterSpacing ?? 0) * scale,
    });
    y += layer.fontSize * layer.lineHeight + 24 * scale;
    return layer;
  });
}
