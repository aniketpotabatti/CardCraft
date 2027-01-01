import type { Layer as CanvasLayer, Slide } from "./types";

const GRID = 8;

export function snap(x: number, y: number, w: number, h: number, slide: Slide, peers: CanvasLayer[] = [], tolerance = 8) {
  const cx = slide.width / 2;
  const cy = slide.height / 2;
  const guides: { x?: number; y?: number } = {};
  let nx = Math.round(x / GRID) * GRID;
  let ny = Math.round(y / GRID) * GRID;
  if (Math.abs(x + w / 2 - cx) < tolerance) {
    nx = cx - w / 2;
    guides.x = cx;
  }
  if (Math.abs(x - slide.padding) < tolerance) {
    nx = slide.padding;
    guides.x = slide.padding;
  }
  if (Math.abs(x + w - (slide.width - slide.padding)) < tolerance) {
    nx = slide.width - slide.padding - w;
    guides.x = slide.width - slide.padding;
  }
  if (Math.abs(y + h / 2 - cy) < tolerance) {
    ny = cy - h / 2;
    guides.y = cy;
  }
  if (Math.abs(y - slide.padding) < tolerance) {
    ny = slide.padding;
    guides.y = slide.padding;
  }
  if (Math.abs(y + h - (slide.height - slide.padding)) < tolerance) {
    ny = slide.height - slide.padding - h;
    guides.y = slide.height - slide.padding;
  }
  const baseX = nx;
  const baseY = ny;
  const ownX = [baseX, baseX + w / 2, baseX + w];
  const ownY = [baseY, baseY + h / 2, baseY + h];
  let bestX = tolerance;
  let bestY = tolerance;
  for (const peer of peers) {
    const peerHeight = peer.type === "text" ? peer.fontSize * peer.lineHeight : peer.height;
    const peerX = [peer.x, peer.x + peer.width / 2, peer.x + peer.width];
    const peerY = [peer.y, peer.y + peerHeight / 2, peer.y + peerHeight];
    for (const targetX of ownX) for (const guideX of peerX) {
      const delta = guideX - targetX;
      if (Math.abs(delta) < bestX) { bestX = Math.abs(delta); nx = baseX + delta; guides.x = guideX; }
    }
    for (const targetY of ownY) for (const guideY of peerY) {
      const delta = guideY - targetY;
      if (Math.abs(delta) < bestY) { bestY = Math.abs(delta); ny = baseY + delta; guides.y = guideY; }
    }
  }
  const gaps: { horizontal: boolean; distance: number; x: number; y: number }[] = [];
  for (const horizontal of [true, false]) {
    const axis = horizontal ? "x" : "y";
    const start = horizontal ? x : y;
    const length = horizontal ? w : h;
    const cross = horizontal ? y : x;
    const breadth = horizontal ? h : w;
    let before = -Infinity;
    let after = Infinity;
    for (const peer of peers) {
      const height = peer.type === "text" ? peer.fontSize * peer.lineHeight : peer.height;
      const edge = horizontal ? peer.y : peer.x;
      if (edge >= cross + breadth || edge + (horizontal ? height : peer.width) <= cross) continue;
      const end = peer[axis] + (horizontal ? peer.width : height);
      if (end <= start) before = Math.max(before, end);
      if (peer[axis] >= start + length) after = Math.min(after, peer[axis]);
    }
    const distance = (after - before - length) / 2;
    let position = horizontal ? nx : ny;
    const centered = Math.abs(before + distance - start) < tolerance;
    if (centered) {
      position = before + distance;
      delete guides[axis];
    }
    let nearest = tolerance;
    for (const guide of slide.rulerGuides ?? []) {
      if (guide.axis !== axis) continue;
      for (const edge of [0, length / 2, length]) {
        const delta = Math.abs(guide.position - edge - start);
        if (delta < nearest) {
          nearest = delta;
          position = guide.position - edge;
          guides[axis] = guide.position;
        }
      }
    }
    if (centered && position === before + distance) {
      const middle = cross + breadth / 2;
      for (const edge of [before, position + length]) {
        gaps.push({ horizontal, distance, x: horizontal ? edge : middle, y: horizontal ? middle : edge });
      }
    }
    if (horizontal) nx = position;
    else ny = position;
  }
  return { x: nx, y: ny, guides, gaps };
}
