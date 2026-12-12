import { expect, test } from "vitest";
import { createSlide, createTextLayer } from "../model/document";
import { snap } from "../model/snapping";

test("snap to peers, balance adjacent gaps and respect explicit guides", () => {
  const slide = createSlide();
  const peer = (x: number) => createTextLayer({ text: "A", width: 100, x, y: 120 });
  const peers = [peer(100), peer(500)];
  expect(snap(102, 300, 100, 60, slide, peers).x).toBe(100);
  const result = snap(303, 120, 100, 60, slide, peers);
  expect(result.x).toBe(300);
  expect(result.gaps.map(g => g.distance)).toEqual([100, 100]);
  slide.rulerGuides = [{axis: "x", position: 305}];
  const guided = snap(303, 120, 100, 60, slide, peers);
  expect(guided.x).toBe(305);
  expect(guided.gaps).toEqual([]);
});
