import { difference, intersection, union, xor } from "polyclip-ts";
import { isOutline } from "./drawing";
import { frameTransform, groupableLayers } from "./frames";
import type { Layer, ShapeLayer } from "./types";

export type ShapeOperation = "union" | "difference" | "intersection" | "xor";
export const shapeOperations = [
  ["union", "Union shapes"], ["difference", "Subtract shapes"],
  ["intersection", "Intersect shapes"], ["xor", "Exclude overlapping shapes"],
] as const;

type XY = [number, number];
type Geometry = XY[][][];

export function booleanOperands(layers: Layer[], ids: string[]): ShapeLayer[] {
  const selection = groupableLayers(layers, ids);
  return selection.every(layer => layer.type === "shape" && !layer.isFrame && !isOutline(layer.shape))
    ? selection as ShapeLayer[] : [];
}

function localPolygons(layer: ShapeLayer): Geometry {
  const { width, height } = layer;
  if (layer.compoundPath) return layer.compoundPath.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x * width, y * height])));
  if (layer.shape === "ellipse" || layer.shape === "polygon" || layer.shape === "star") {
    const sides = layer.shape === "ellipse" ? 128 : layer.sides ?? (layer.shape === "star" ? 5 : 3);
    const count = layer.shape === "star" ? sides * 2 : sides;
    return [[Array.from({ length: count }, (_, index): XY => {
      const angle = index * 2 * Math.PI / count - Math.PI / 2;
      const r = layer.shape === "star" && index % 2 ? 0.45 : 1;
      return [width * (1 + r * Math.cos(angle)) / 2, height * (1 + r * Math.sin(angle)) / 2];
    })]];
  }
  const radius = Math.max(0, Math.min(layer.cornerRadius, width / 2, height / 2));
  if (!radius) return [[[[0, 0], [width, 0], [width, height], [0, height]]]];
  const corners: XY[] = [[width - radius, radius], [width - radius, height - radius], [radius, height - radius], [radius, radius]];
  return [[corners.flatMap(([x, y], quadrant) => Array.from({ length: 17 }, (_, index): XY => {
    const angle = (quadrant - 1 + index / 16) * Math.PI / 2;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  }))]];
}

function pagePolygons(layer: ShapeLayer): Geometry {
  const matrix = frameTransform(layer.shape === "ellipse" ? { ...layer, isMask: true } : layer);
  return localPolygons(layer).map(polygon => polygon.map(ring => ring.map(([x, y]) => {
    const result = matrix.transformPoint({ x, y });
    return [result.x, result.y];
  })));
}

export function combineShapes(operands: ShapeLayer[], operation: ShapeOperation) {
  const [first, ...rest] = operands.map(pagePolygons);
  const result = { union, difference, intersection, xor }[operation](first, ...rest);
  if (!result.length) return;
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity, pointCount = 0;
  for (const polygon of result) for (const ring of polygon) for (const [px, py] of ring) {
    pointCount++;
    x = Math.min(x, px);
    y = Math.min(y, py);
    right = Math.max(right, px);
    bottom = Math.max(bottom, py);
  }
  if (pointCount > 20_000 || right <= x || bottom <= y) return;
  const width = Math.max(1, right - x), height = Math.max(1, bottom - y);
  const compoundPath: Geometry = result.map(polygon => polygon.map(ring => ring.map(([px, py]) => [(px - x) / width, (py - y) / height])));
  return { x, y, width, height, compoundPath };
}
