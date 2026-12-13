import { expect, test } from "vitest";
import { coverCrop } from "../lib/crop";
import { createProject } from "../model/document";
import { resizePageCopies } from "../model/smart-resize";
import { isSlide } from "../model/validation";

test("resize preserves the focal pixel, branding anchor and proportional margins", () => {
  const source = createProject().slides[0];
  const crop = { x: .62, y: .4, zoom: 2 };
  source.background = { kind: "image", assetId: "a", crop, blur: 0, dim: 0 };
  const before = structuredClone(source);
  const [copy] = resizePageCopies(source, ["youtube-thumbnail"], { a: { width: 2000, height: 1500 } });
  expect(source).toEqual(before);
  expect(isSlide(copy)).toBe(true);
  expect(copy.watermark.position).toBe(source.watermark.position);
  expect(copy.paddingX).toBeCloseTo((source.paddingX ?? source.padding)*1280/source.width);
  expect(copy.paddingY).toBeCloseTo((source.paddingY ?? source.padding)*720/source.height);
  if (copy.background.kind !== "image" || !copy.background.crop) throw new Error("Missing image crop");
  const old = coverCrop(2000,1500,source.width,source.height,crop);
  const next = coverCrop(2000,1500,1280,720,copy.background.crop);
  expect(next.x+next.width/2).toBeCloseTo(old.x+old.width/2);
  expect(next.y+next.height/2).toBeCloseTo(old.y+old.height/2);
});
