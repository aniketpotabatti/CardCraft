import { duplicateSlide } from "./document";
import { groupTransform } from "./frames";
import { aspectById } from "./presets";
import type { AspectId, ShapeLayer, Slide } from "./types";

export function resizePageCopies(source: Slide, formats: AspectId[]) {
  return formats.map(format => {
    const target = aspectById(format);
    const scale = Math.min(target.width / source.width, target.height / source.height);
    const origin = { x: 0, y: 0, width: source.width, height: source.height, rotation: 0 } as ShapeLayer;
    const transform = groupTransform(origin, { ...origin, width: source.width * scale, height: source.height * scale,
      x: (target.width - source.width * scale) / 2, y: (target.height - source.height * scale) / 2 });
    const copy = duplicateSlide(source);
    return { ...copy, aspect: format, width: target.width, height: target.height,
      name: `${source.name ?? "Page"} · ${target.label}`.slice(0, 256),
      layers: copy.layers.map(layer => transform.apply(layer)) };
  });
}

export function parseCsv(input: string, reportRow?: (number: number, message: string) => void) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, endedQuote = false;
  const source = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') { quoted = false; endedQuote = true; }
      else cell += char;
      continue;
    }
    if (char === "," || char === "\n") {
      row.push(cell); cell = ""; endedQuote = false;
      if (char === "\n") { if (row.some(item => item.trim())) rows.push(row); row = []; }
    } else if (char === '"' && !cell && !endedQuote) quoted = true;
    else if (char === '"' || endedQuote) throw new Error("Check quotes in the CSV.");
    else cell += char;
  }
  if (quoted) throw new Error("A quoted CSV value is incomplete.");
  row.push(cell);
  if (row.some(item => item.trim())) rows.push(row);
  const [first, ...records] = rows;
  if (!first || !records.length) throw new Error("Provide a header and at least one data row.");
  const columns = first.map(column => column.trim());
  if (columns.some(column => !column) || new Set(columns).size !== columns.length) throw new Error("Give every column a unique header.");
  return records.map((record, index) => {
    if (record.length !== columns.length) {
      const message = `Expected ${columns.length} columns and found ${record.length}.`;
      if (!reportRow) throw new Error(`Row ${index + 2}: ${message}`);
      reportRow(index + 2, message);
      return null;
    }
    return new Map(columns.map((column, position) => [column, record[position]]));
  });
}

export function csvBindings(source: Slide) {
  const fields = [{ name: "Page name", text: source.name ?? "" }, ...source.layers.flatMap(layer =>
    layer.type === "text" ? [{ name: layer.name || "Text", text: layer.text }] :
    layer.type === "image" ? [{ name: "Image", text: layer.name ?? "" }] : [])];
  return fields.flatMap(field => [...field.text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)]
    .map(match => ({ column: match[1].trim(), target: field.name })));
}

export function csvPageCopies(source: Slide, rows: Map<string, string>[], imageNames: Map<string, string>, offset = 0) {
  const substitute = (content: string, row: Map<string, string>) => content.replaceAll(/\{\{\s*([^{}]+?)\s*\}\}/g,
    (match, key: string) => row.get(key.trim()) ?? match);
  return rows.map((row, index) => {
    const page = duplicateSlide(source);
    const layers = page.layers.map(layer => {
      if (layer.type === "text") {
        const text = substitute(layer.text, row);
        if (text.length > 100_000) throw new Error("A generated text layer exceeds the length limit.");
        return { ...layer, text, ...(text !== layer.text ? { contentLink: undefined } : {}) };
      }
      if (layer.type === "image" && layer.name && /^\{\{.+\}\}$/.test(layer.name)) {
        const name = substitute(layer.name, row).trim();
        const assetId = imageNames.get(name.toLowerCase());
        if (!assetId) throw new Error(`Image “${name}” is missing from Your media.`);
        return { ...layer, assetId, videoAssetId: undefined, contentLink: undefined };
      }
      return layer;
    });
    return { ...page, layers, name: `${substitute(source.name ?? "Page", row)} · ${offset + index + 1}`.slice(0, 256) };
  });
}
