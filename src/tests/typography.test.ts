import { expect, test } from "vitest";
import { formatRange, rebaseSpans } from "../model/typography";
import type { TextLayer } from "../model/types";

test("overlapping formatting preserves surrounding styles and can be cleared locally", () => {
  const spans = formatRange([], 1, 5, { fontWeight: 700 });
  const colored = formatRange(spans, 3, 7, { color: "#ffffff" });
  expect(colored[1]).toEqual({ start: 3, end: 5, fontWeight: 700, color: "#ffffff" });
  expect(formatRange(colored, 2, 6)).toEqual([
    { start: 1, end: 2, fontWeight: 700 },
    { start: 6, end: 7, color: "#ffffff" },
  ]);
});

test("insertion and deletion move the formatted range with its text", () => {
  const layer = { text: "Hi world", spans: formatRange([], 3, 8, { fontSize: 36 }) } as TextLayer;
  expect(rebaseSpans(layer, "Hello world")).toEqual([{ start: 6, end: 11, fontSize: 36 }]);
  expect(rebaseSpans(layer, "Hi ")).toEqual([]);
});
