import type { TextFormat, TextLayer, TextSpan } from "./types";

export function formatRange(spans: TextSpan[] = [], start: number, end: number, patch?: TextFormat) {
  const boundaries = [...new Set([start, end, ...spans.flatMap(span => [span.start, span.end])])].sort((a,b) => a-b);
  const result: TextSpan[] = [];
  let cursor = 0;
  for (let i = 1; i < boundaries.length; i++) {
    const from = boundaries[i-1], to = boundaries[i];
    while (cursor < spans.length && spans[cursor].end <= from) cursor++;
    const prior = spans[cursor]?.start <= from ? spans[cursor] : undefined;
    const selected = from >= start && to <= end;
    if (selected ? !patch : !prior) continue;
    result.push({...prior, ...(selected ? patch : {}), start: from, end: to});
  }
  return result;
}

export function rebaseSpans(layer: TextLayer, text: string) {
  if (!layer.spans?.length || text === layer.text) return layer.spans;
  const old = layer.text;
  let start = 0, tail = 0;
  while (start < Math.min(old.length, text.length) && old[start] === text[start]) start++;
  while (tail < Math.min(old.length, text.length) - start && old.at(-1-tail) === text.at(-1-tail)) tail++;
  const delta = text.length - old.length;
  return layer.spans.map(span => ({
    ...span,
    start: span.start <= start ? span.start : Math.max(start, span.start + delta, text.length - tail),
    end: span.end <= start ? span.end : span.end >= old.length - tail ? span.end + delta : start,
  })).filter(span => span.end > span.start);
}

export function styled(layer: TextLayer) {
  return !!(layer.spans?.length || layer.list || layer.indent || layer.paragraphGap || layer.fitHeight ||
    layer.curve || layer.textPath || layer.highlight);
}

type Run = {
  text: string; x: number; y: number; width: number; angle: number; size: number; weight: number;
  color?: string; highlight?: string;
};

export function fontSpec(layer: TextLayer, size: number, weight: number) {
  return (layer.italic ? "italic " : "") + weight + " " + size + "px " + JSON.stringify(layer.fontFamily);
}

export function layoutText(layer: TextLayer) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const path = layer.textPath || layer.curve ? document.createElementNS("http://www.w3.org/2000/svg", "path") : null;
  const rise = (layer.curve ?? 0) * layer.width / 200;
  path?.setAttribute("d", layer.textPath || `M0 ${Math.max(0,rise)} Q${layer.width/2} ${Math.max(0,rise)-2*rise} ${layer.width} ${Math.max(0,rise)}`);
  const length = path?.getTotalLength() || layer.width;
  const indent = Math.min(layer.indent ?? 0, length - 1);
  const graphemes = new Intl.Segmenter(undefined, {granularity:"grapheme"});
  function arrange(factor: number) {
    const runs: Run[] = [];
    let height = 0, offset = 0, overflow = false, index = 0;
    const spans = layer.spans ?? [];
    const paragraphs = layer.text.split("\n");
    for (const [n, paragraph] of paragraphs.entries()) {
      if (n) height += layer.paragraphGap ?? 0;
      let line: Run[] = [], width = 0;
      function finish() {
        let size = layer.fontSize * factor;
        for (const run of line) size = Math.max(size, run.size);
        const baseline = height + size * (layer.lineHeight / 2 + .34);
        const space = length - width - indent;
        let x = indent + (layer.align === "center" ? space / 2 : layer.align === "right" ? space : 0);
        if (space < -0.01) overflow = true;
        for (const run of line) {
          run.x = x;
          run.y = baseline;
          if (path) {
            const mid = x + run.width/2;
            const point = path.getPointAtLength(mid);
            const a = path.getPointAtLength(mid - .5), b = path.getPointAtLength(mid + .5);
            run.angle = Math.atan2(b.y-a.y, b.x-a.x);
            run.x = point.x - Math.cos(run.angle)*run.width/2;
            run.y += point.y - Math.sin(run.angle)*run.width/2;
          }
          x += run.width;
          runs.push(run);
        }
        height += size * layer.lineHeight;
        width = 0;
        line = [];
      }
      function append(text: string, format: TextFormat = {}) {
        const size = (format.fontSize ?? layer.fontSize)*factor;
        const weight = format.fontWeight ?? layer.fontWeight;
        ctx.font = fontSpec(layer, size, weight);
        ctx.letterSpacing = layer.letterSpacing + "px";
        const advance = ctx.measureText(text).width;
        if (width + advance > length-indent && line.length) finish();
        line.push({text, width:advance, size, weight, x:0, y:0, angle:0, color:format.color, highlight:format.highlight ?? layer.highlight});
        width += advance;
      }
      if (layer.list) append(layer.list === "bullet" ? "• " : (n+1) + ". ");
      for (const match of paragraph.matchAll(/\S+|\s+/gu)) {
        const start = offset + match.index;
        while (index < spans.length && spans[index].end <= start) index++;
        const span = spans[index];
        const word = layer.uppercase ? match[0].toUpperCase() : match[0];
        const split = path || (span && span.start < start + match[0].length);
        if (!split) {
          ctx.font = fontSpec(layer, layer.fontSize*factor, layer.fontWeight);
          ctx.letterSpacing = layer.letterSpacing + "px";
          if (ctx.measureText(word).width <= length-indent) { append(word); continue; }
        }
        for (const part of graphemes.segment(match[0])) {
          const at = start + part.index;
          while (index < spans.length && spans[index].end <= at) index++;
          append(layer.uppercase ? part.segment.toUpperCase() : part.segment, spans[index]?.start <= at ? spans[index] : undefined);
        }
      }
      finish();
      offset += paragraph.length + 1;
    }
    for (const run of runs) height = Math.max(height, run.y + run.size * .25);
    return {runs, height, overflow, factor};
  }
  let result = arrange(1);
  if (layer.fitHeight && (result.height > layer.fitHeight || result.overflow)) {
    let low = Math.min(1, 1/layer.fontSize), high = 1;
    for (let i=0; i<10; i++) {
      const mid = (low+high)/2;
      const trial = arrange(mid);
      if (trial.height > layer.fitHeight || trial.overflow) high = mid;
      else low = mid;
    }
    result = arrange(low);
  }
  return result;
}
