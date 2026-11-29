import type { LayoutId, LayoutSlot, Slide, TextRole } from "./types";

export function contentBox(slide: Pick<Slide, "width" | "height" | "padding">) {
  const { width, height, padding } = slide;
  return {
    x: padding,
    y: padding,
    width: Math.max(1, width - padding * 2),
    height: Math.max(1, height - padding * 2),
  };
}

function rect(
  id: string,
  kind: LayoutSlot["kind"],
  x: number,
  y: number,
  width: number,
  height: number,
  role?: TextRole,
): LayoutSlot {
  return { id, kind, x, y, width, height, role };
}

export function slotsForSlide(slide: Pick<Slide, "width" | "height" | "padding" | "gap" | "layoutId">): LayoutSlot[] {
  const box = contentBox(slide);
  const gap = slide.gap;
  const slots = slotsInBox(slide.layoutId, box.x, box.y, box.width, box.height, gap);
  if (slide.layoutId === "full-bleed-hero") {
    slots[0] = rect("image-1", "image", 0, 0, slide.width, slide.height);
  }
  return slots;
}

export function slotsInBox(
  layoutId: LayoutId,
  x: number,
  y: number,
  width: number,
  height: number,
  gap: number,
): LayoutSlot[] {
  const g = Math.min(gap, width / 4, height / 4);

  switch (layoutId) {
    case "editorial-split": {
      const imageW = (width - g) * 0.54;
      const textX = x + imageW + g;
      const textW = width - imageW - g;
      return [
        rect("image-1", "image", x, y, imageW, height),
        rect("text-title", "text", textX, y + height * 0.18, textW, height * 0.25, "title"),
        rect("text-body", "text", textX, y + height * 0.55, textW, height * 0.38, "body"),
      ];
    }
    case "full-bleed-hero":
      return [
        rect("image-1", "image", x, y, width, height),
        rect("text-title", "text", x, y + height * 0.64, width * 0.8, height * 0.15, "title"),
        rect("text-body", "text", x, y + height * 0.84, width * 0.8, height * 0.16, "body"),
      ];
    case "feature-mosaic": {
      const top = (height - g) * 0.62;
      const col = (width - g) / 2;
      return [
        rect("image-1", "image", x, y, width, top),
        rect("image-2", "image", x, y + top + g, col, height - top - g),
        rect("image-3", "image", x + col + g, y + top + g, col, height - top - g),
      ];
    }
    case "comparison": {
      const col = (width - g) / 2;
      return [
        rect("text-title", "text", x, y, width, height * 0.15, "title"),
        rect("image-1", "image", x, y + height * 0.21, col, height * 0.55),
        rect("image-2", "image", x + col + g, y + height * 0.21, col, height * 0.55),
        rect("text-caption-left", "text", x, y + height * 0.82, col, height * 0.18, "caption"),
        rect("text-caption-right", "text", x + col + g, y + height * 0.82, col, height * 0.18, "caption"),
      ];
    }
    case "three-step":
      return [
        rect("text-title", "text", x, y, width, height * 0.2, "title"),
        ...[0, 1, 2].map(index => rect(`text-step-${index + 1}`, "text", x, y + height * (0.29 + 0.23 * index), width, height * 0.2, "body")),
      ];
    case "testimonial": {
      const portrait = Math.min(width * 0.21, height * 0.25);
      return [
        rect("text-title", "text", x, y + height * 0.15, width * 0.9, height * 0.42, "title"),
        rect("image-1", "image", x, y + height * 0.66, portrait, portrait),
        rect("text-caption", "text", x + portrait + g, y + height * 0.74, width - portrait - g, height * 0.2, "caption"),
      ];
    }
    case "quote":
      return [rect("text-main", "text", x + width * 0.06, y + height * 0.22, width * 0.88, height * 0.56, "title")];
    case "image-caption": {
      const captionH = Math.min(220, height * 0.22);
      const imageH = height - captionH - g;
      return [
        rect("image-1", "image", x, y, width, imageH),
        rect("text-caption", "text", x, y + imageH + g, width, captionH, "caption"),
      ];
    }
    case "x-2up": {
      const col = (width - g) / 2;
      return [
        rect("image-1", "image", x, y, col, height),
        rect("image-2", "image", x + col + g, y, col, height),
      ];
    }
    case "x-3up": {
      const leftW = (width - g) * 0.56;
      const rightW = width - g - leftW;
      const row = (height - g) / 2;
      return [
        rect("image-1", "image", x, y, leftW, height),
        rect("image-2", "image", x + leftW + g, y, rightW, row),
        rect("image-3", "image", x + leftW + g, y + row + g, rightW, row),
      ];
    }
    case "x-4up": {
      const col = (width - g) / 2;
      const row = (height - g) / 2;
      return [
        rect("image-1", "image", x, y, col, row),
        rect("image-2", "image", x + col + g, y, col, row),
        rect("image-3", "image", x, y + row + g, col, row),
        rect("image-4", "image", x + col + g, y + row + g, col, row),
      ];
    }
    case "carousel-cover":
      return [
        rect("text-title", "text", x + width * 0.04, y + height * 0.28, width * 0.92, height * 0.36, "title"),
        rect("text-body", "text", x + width * 0.04, y + height * 0.68, width * 0.92, height * 0.16, "body"),
      ];
    case "carousel-content": {
      const counterH = 48;
      const headingH = Math.min(160, height * 0.18);
      const bodyY = y + headingH + g;
      const bodyH = height - headingH - g - counterH - g;
      return [
        rect("text-title", "text", x, y, width, headingH, "title"),
        rect("text-body", "text", x, bodyY, width, Math.max(80, bodyH), "body"),
        rect("text-counter", "text", x, y + height - counterH, width, counterH, "counter"),
      ];
    }
  }
}

export function imageSlots(slide: Pick<Slide, "width" | "height" | "padding" | "gap" | "layoutId">) {
  return slotsForSlide(slide).filter((slot) => slot.kind === "image");
}

export function textSlots(slide: Pick<Slide, "width" | "height" | "padding" | "gap" | "layoutId">) {
  return slotsForSlide(slide).filter((slot) => slot.kind === "text");
}
