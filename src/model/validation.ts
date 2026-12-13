import { effectFields, effectNames, shaderNames } from "./effects";
import { imageAdjustments } from "./paints";
import { isDrawingTool } from "./drawing";
import type { Background, Layer, Project, Slide } from "./types";

export const MAX_PROJECT_PAGES = 200;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const hasText = (value: unknown, limit = 1000): value is string => typeof value === "string" && value.length <= limit;
const finite = (value: unknown, min = -100_000, max = 100_000): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const optionalFinite = (record: Record<string, unknown>, key: string, min = -100_000, max = 100_000) => record[key] === undefined || finite(record[key], min, max);
const optionalBoolean = (record: Record<string, unknown>, key: string) => record[key] === undefined || typeof record[key] === "boolean";

function isCrop(value: unknown) {
  return isRecord(value) && finite(value.x, 0, 1) && finite(value.y, 0, 1) && finite(value.zoom, 0.1, 100);
}

function isBackground(value: unknown): value is Background {
  if (!isRecord(value)) return false;
  if (value.kind === "solid") return hasText(value.color, 32) && optionalFinite(value, "opacity", 0, 1);
  if (value.kind === "gradient") return hasText(value.from, 32) && hasText(value.to, 32) && finite(value.angle, -360, 360);
  if (value.kind === "image") return hasText(value.assetId, 256) && finite(value.blur, 0, 100) && finite(value.dim, 0, 1) && (value.crop === undefined || isCrop(value.crop));
  return false;
}

function isLayoutGuide(value: unknown) {
  return isRecord(value) && hasText(value.id, 256) && ["grid", "columns", "rows"].includes(String(value.type))
    && finite(value.count, 1, 100) && finite(value.size, 1, 10_000) && finite(value.gutter, 0, 100_000)
    && finite(value.margin, 0, 100_000) && hasText(value.color, 32) && finite(value.opacity, 0, 1)
    && typeof value.visible === "boolean";
}

function isAutoLayout(value: unknown) {
  return isRecord(value) && ["horizontal", "vertical", "grid"].includes(String(value.flow))
    && optionalBoolean(value,"autoGap") && typeof value.wrap === "boolean" && finite(value.gap, 0, 100_000)
    && finite(value.paddingTop, 0, 100_000) && finite(value.paddingRight, 0, 100_000)
    && finite(value.paddingBottom, 0, 100_000) && finite(value.paddingLeft, 0, 100_000)
    && ["start", "center", "end"].includes(String(value.alignmentX))
    && ["start", "center", "end"].includes(String(value.alignmentY)) && finite(value.gridColumns, 1, 100);
}

function isExportConfiguration(value: unknown) {
  return isRecord(value) && hasText(value.id, 256) && ["image/png", "image/webp", "image/jpeg", "image/svg+xml", "application/pdf"].includes(String(value.format))
    && [1, 2, 3, 4].includes(Number(value.scale)) && hasText(value.suffix, 32) && (value.background === undefined || (typeof value.background === "string" && /^#[0-9a-f]{6}$/i.test(value.background)));
}

function isStrokeStyle(value: unknown) {
  return isRecord(value) && ["basic", "dynamic", "brush"].includes(String(value.mode))
    && ["butt", "round", "square"].includes(String(value.cap))
    && ["miter", "round", "bevel"].includes(String(value.join))
    && ["inside", "center", "outside"].includes(String(value.position))
    && ["none", "arrow", "dot"].includes(String(value.start))
    && ["none", "arrow", "dot"].includes(String(value.end))
    && finite(value.dash, 0, 10000) && finite(value.gap, 0, 10000)
    && Array.isArray(value.profile) && value.profile.length === 3 && value.profile.every(item => finite(item, 0, 1))
    && finite(value.frequency, 1, 100) && finite(value.wiggle, 0, 1) && finite(value.smoothing, 0, 1)
    && ["felt", "dry", "chisel"].includes(String(value.brush)) && typeof value.reverse === "boolean";
}

function isAdditionalFill(value: unknown) {
  return isRecord(value) && hasText(value.id, 256) && hasText(value.color, 32)
    && finite(value.opacity, 0, 1) && typeof value.visible === "boolean";
}

function validEffects(value: Record<string, unknown>) {
  return optionalBoolean(value, "isolated") && (value.effects === undefined ||
    (Array.isArray(value.effects) && value.effects.length <= 20 && value.effects.every(effect =>
      isRecord(effect) && hasText(effect.id, 256) && Object.hasOwn(effectNames, String(effect.kind))
      && typeof effect.visible === "boolean" && optionalBoolean(effect, "legacy") && typeof effect.progressive === "boolean"
      && hasText(effect.color, 32) && hasText(effect.color2, 32)
      && ["mono", "duo", "multi"].includes(String(effect.noiseMode))
      && Object.hasOwn(shaderNames, String(effect.shader))
      && Object.entries(effectFields).every(([key, [min, max]]) => finite(effect[key], min, max)))));
}

function isPaint(value: unknown) {
  if (!isRecord(value) || !isAdditionalFill(value)) return false;
  if (value.kind !== undefined && !["solid", "gradient", "image", "video", "pattern", "shader"].includes(String(value.kind))) return false;
  if ((value.assetId !== undefined && !hasText(value.assetId, 256)) || (value.posterId !== undefined && !hasText(value.posterId, 256))) return false;
  if (value.shader !== undefined && !Object.hasOwn(shaderNames, String(value.shader))) return false;
  if (value.crop !== undefined && !isCrop(value.crop)) return false;
  if (value.fit !== undefined && value.fit !== "cover" && value.fit !== "contain") return false;
  if (value.adjustments !== undefined) {
    const adjustments = value.adjustments;
    if (!isRecord(adjustments) || !imageAdjustments.every(key => optionalFinite(adjustments, key, -100, 100))) return false;
  }
  const gradient = value.gradient;
  if (gradient !== undefined && (!isRecord(gradient) || !["linear", "radial", "angular", "diamond"].includes(String(gradient.type))
    || !finite(gradient.x, 0, 1) || !finite(gradient.y, 0, 1) || !finite(gradient.angle, -360, 360) || !finite(gradient.size, 0.01, 8)
    || !Array.isArray(gradient.stops) || gradient.stops.length < 2 || gradient.stops.length > 32
    || !gradient.stops.every(stop => isRecord(stop) && hasText(stop.id, 256) && finite(stop.position, 0, 1) && typeof stop.color === "string" && /^#[0-9a-f]{6}$/i.test(stop.color) && finite(stop.opacity, 0, 1)))) return false;
  const pattern = value.pattern;
  return pattern === undefined || (isRecord(pattern) && hasText(pattern.sourceId, 256) && finite(pattern.scale, 0.01, 4)
    && finite(pattern.gapX, 0, 1000) && finite(pattern.gapY, 0, 1000) && finite(pattern.angle, -360, 360)
    && ["start", "center", "end"].includes(String(pattern.align)));
}

function hasValidPaints(value: Record<string, unknown>) {
  return [value.fills, value.strokes].every(stack =>
    stack === undefined || (Array.isArray(stack) && stack.length <= 32 && stack.every(isPaint)));
}

function isConstraints(value: unknown) {
  return isRecord(value)
    && ["left", "right", "center", "left-right", "scale"].includes(String(value.horizontal))
    && ["top", "bottom", "center", "top-bottom", "scale"].includes(String(value.vertical));
}

function isAutoSizing(value: unknown) {
  return isRecord(value) && optionalBoolean(value,"absolute")
    && ["minWidth","maxWidth","minHeight","maxHeight"].every(key => optionalFinite(value,key,1,100000))
    && (value.width === undefined || ["fixed", "fill", "hug"].includes(String(value.width)))
    && (value.height === undefined || ["fixed", "fill", "hug"].includes(String(value.height)));
}

export function isLayer(value: unknown): value is Layer {
  if (!isRecord(value) || (value.name !== undefined && !hasText(value.name, 256)) || !optionalBoolean(value, "strokeVisible") || !hasText(value.id, 256) || !finite(value.x) || !finite(value.y) || !finite(value.width, 1, 100_000)) return false;
  if (!optionalFinite(value, "rotation", -360_000, 360_000) || !optionalFinite(value, "opacity", 0, 1)) return false;
  if (value.carouselPart !== undefined && (value.type !== "text" || !["header","footer","number"].includes(String(value.carouselPart)))) return false;
  if (value.componentPartId !== undefined && !hasText(value.componentPartId,256)) return false;
  if (value.componentLink !== undefined && (!isRecord(value.componentLink) ||
    !hasText(value.componentLink.id,256) || !hasText(value.componentLink.variantId,256))) return false;
  if (value.contentLink !== undefined && !hasText(value.contentLink, 80)) return false;
  if (value.blendMode !== undefined && !["source-over", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion"].includes(String(value.blendMode))) return false;
  if (!optionalBoolean(value, "shadowEnabled") || !optionalFinite(value, "shadow", 0, 1000) || !optionalFinite(value, "shadowOpacity", 0, 1)
    || !optionalFinite(value, "shadowOffsetX", -100_000, 100_000) || !optionalFinite(value, "shadowOffsetY", -100_000, 100_000)
    || (value.shadowColor !== undefined && !hasText(value.shadowColor, 32))) return false;
  if (!hasValidPaints(value) || !validEffects(value)) return false;
  const transition = value.prototypeTransition;
  if (transition !== undefined && (!isRecord(transition) || !["instant", "fade", "slide"].includes(String(transition.type)) ||
    !finite(transition.duration, 80, 1200) || !["ease-out", "ease-in-out", "linear"].includes(String(transition.easing)))) return false;
  if (value.exportSettings !== undefined && (!Array.isArray(value.exportSettings) || value.exportSettings.length > 12 || !value.exportSettings.every(isExportConfiguration))) return false;
  if (value.constraints !== undefined && !isConstraints(value.constraints)) return false;
  if (value.autoSizing !== undefined && !isAutoSizing(value.autoSizing)) return false;
  if (value.type === "text") {
    if (!optionalFinite(value, "paragraphGap", 0, 10000) || !optionalFinite(value, "indent", 0, 10000)
      || !optionalFinite(value, "curve", -100, 100) || !optionalFinite(value, "fitHeight", 1, 100000)
      || (value.list !== undefined && value.list !== "bullet" && value.list !== "number")
      || (value.textPath !== undefined && (!hasText(value.textPath, 100000) || !/^M[MLCQZ0-9., eE+\-]+$/.test(value.textPath)))
      || (value.highlight !== undefined && !hasText(value.highlight, 32))
      || (value.styleName !== undefined && !hasText(value.styleName, 80))) return false;
    if (value.spans !== undefined) {
      let end = 0;
      if (!Array.isArray(value.spans) || value.spans.length > 100000) return false;
      for (const span of value.spans) {
        if (!isRecord(span) || !finite(span.start,end,100000) || !finite(span.end,span.start+1,100000)
          || !Number.isInteger(span.start) || !Number.isInteger(span.end)
          || !optionalFinite(span,"fontSize",1,10000) || !optionalFinite(span,"fontWeight",1,1000)
          || (span.color !== undefined && !hasText(span.color,32)) || (span.highlight !== undefined && !hasText(span.highlight,32))) return false;
        end = span.end;
      }
    }
    return hasText(value.text, 100_000) && hasText(value.fontFamily, 128) && finite(value.fontSize, 1, 10_000)
      && finite(value.fontWeight, 1, 1000) && finite(value.lineHeight, 0.1, 20) && finite(value.letterSpacing, -1000, 1000)
      && ["left", "center", "right"].includes(String(value.align)) && hasText(value.color, 32)
      && optionalFinite(value, "fillOpacity", 0, 1) && optionalBoolean(value, "fillVisible") && optionalFinite(value, "strokeWidth", 0, 10_000)
      && (value.additionalFills === undefined || (Array.isArray(value.additionalFills) && value.additionalFills.length <= 32 && value.additionalFills.every(isAdditionalFill)));
  }
  if (value.type === "image") {
    if (!optionalFinite(value, "cropAngle", -180, 180)) return false;
    const mask = value.imageMask;
    if (mask !== undefined && (!isRecord(mask) || !hasText(mask.name, 256) ||
      !hasText(mask.path, 100000) || !/^M[MLHVCSQTAZ0-9e., +_-]+$/i.test(String(mask.path)))) return false;
    const adjustments = value.adjustments;
    if (adjustments !== undefined && (!isRecord(adjustments) ||
      !imageAdjustments.every(key => optionalFinite(adjustments, key, -100, 100)))) return false;
    return hasText(value.assetId, 256) && finite(value.height, 1, 100_000) && isCrop(value.crop)
      && finite(value.cornerRadius, 0, 100_000) && optionalFinite(value, "strokeWidth", 0, 10_000);
  }
  if (value.type === "shape") {
    if (value.glyphs !== undefined && (!Array.isArray(value.glyphs) || value.glyphs.length > 100000 ||
      !value.glyphs.every(command => isRecord(command) && Array.isArray(command.coords) &&
        new Map([["M",2],["L",2],["C",6],["Q",4],["Z",0]]).get(String(command.op)) === command.coords.length &&
        command.coords.every(Number.isFinite)))) return false;
    return (value.strokeStyle === undefined || isStrokeStyle(value.strokeStyle))
      && optionalBoolean(value, "clipContent")
      && optionalBoolean(value, "isMask") && optionalBoolean(value, "isGroup")
      && (value.compoundPath === undefined || validCompoundPath(value.compoundPath))
      && (value.layoutGuides === undefined || (Array.isArray(value.layoutGuides) && value.layoutGuides.length <= 32 && value.layoutGuides.every(isLayoutGuide)))
      && (value.autoLayout === undefined || isAutoLayout(value.autoLayout)) && isDrawingTool(String(value.shape)) && (value.points === undefined || (Array.isArray(value.points) && value.points.length <= 100000 && value.points.every(p => isRecord(p) && finite(p.x, 0, 1) && finite(p.y, 0, 1) && optionalFinite(p, "handleX") && optionalFinite(p, "handleY")))) && (value.sides === undefined || (Number.isInteger(value.sides) && finite(value.sides, 3, 60))) && finite(value.height, 1, 100_000)
      && hasText(value.fill, 32) && finite(value.cornerRadius, 0, 100_000) && optionalBoolean(value, "backgroundVisible") && optionalBoolean(value, "shadowEnabled")
    && optionalBoolean(value, "strokeVisible") && optionalFinite(value, "shadow", 0, 1000)
      && optionalFinite(value, "fillOpacity", 0, 1) && optionalBoolean(value, "fillVisible") && optionalFinite(value, "strokeWidth", 0, 10_000)
      && (value.additionalFills === undefined || (Array.isArray(value.additionalFills) && value.additionalFills.length <= 32 && value.additionalFills.every(isAdditionalFill)));
  }
  return false;
}

function validCompoundPath(value: unknown) {
  if (!Array.isArray(value)) return false;
  let points = 0;
  return value.length > 0 && value.every(polygon =>
    Array.isArray(polygon) && polygon.length > 0 && polygon.every(ring => {
      if (!Array.isArray(ring) || ring.length < 4 || (points += ring.length) > 20_000) return false;
      return ring.every(point => Array.isArray(point) && point.length === 2 && point.every(coordinate => finite(coordinate, 0, 1)));
    }));
}

export function isSlide(value: unknown): value is Slide {
  if (!isRecord(value) || (value.name !== undefined && !hasText(value.name, 256)) || !hasText(value.id, 256) || !isBackground(value.background) || !Array.isArray(value.layers) || value.layers.length > 1000) return false;
  if (value.section !== undefined && !hasText(value.section, 80)) return false;
  if (value.publishingCaption !== undefined && !hasText(value.publishingCaption, 10000) ||
      value.altText !== undefined && !hasText(value.altText, 2000)) return false;
  if (value.reviewDecision !== undefined && (!isRecord(value.reviewDecision) ||
    !["approved", "changes"].includes(String(value.reviewDecision.status)) ||
    !hasText(value.reviewDecision.revision, 64) || !hasText(value.reviewDecision.snapshotId, 256))) return false;
  if (value.rulerGuides !== undefined && (!Array.isArray(value.rulerGuides) ||
      !value.rulerGuides.every(guide => isRecord(guide) && (guide.axis === "x" || guide.axis === "y") && finite(guide.position)))) return false;
  if (!finite(value.width, 1, 100_000) || !finite(value.height, 1, 100_000) || !finite(value.padding, 0, 100_000) || !finite(value.gap, 0, 100_000) || !finite(value.cornerRadius, 0, 100_000)) return false;
  if (!value.layers.every(isLayer) || !isRecord(value.watermark)) return false;
  return typeof value.watermark.enabled === "boolean" && finite(value.watermark.size, 0, 100_000)
    && (value.watermark.brandName === undefined || hasText(value.watermark.brandName, 72))
    && (value.watermark.socialHandle === undefined || hasText(value.watermark.socialHandle, 72))
    && finite(value.watermark.opacity, 0, 1) && ["tl", "tr", "bl", "bc", "br"].includes(String(value.watermark.position))
    && ["auto", "light", "dark"].includes(String(value.watermark.tone))
    && optionalFinite(value, "paddingX", 0, 100_000) && optionalFinite(value, "paddingY", 0, 100_000)
    && optionalFinite(value, "strokeWidth", 0, 10_000) && optionalFinite(value, "strokeOpacity", 0, 1)
    && hasValidPaints(value) && validEffects(value) && optionalBoolean(value, "backgroundVisible") && optionalBoolean(value, "shadowEnabled")
    && optionalBoolean(value, "strokeVisible") && optionalFinite(value, "shadow", 0, 1000) && optionalFinite(value, "shadowOpacity", 0, 1)
    && optionalFinite(value, "shadowOffsetX", -100_000, 100_000) && optionalFinite(value, "shadowOffsetY", -100_000, 100_000)
    && (value.shadowColor === undefined || hasText(value.shadowColor, 32))
    && (value.autoLayout === undefined || isAutoLayout(value.autoLayout))
    && (value.exportSettings === undefined || (Array.isArray(value.exportSettings) && value.exportSettings.length <= 12 && value.exportSettings.every(isExportConfiguration)))
    && (value.layoutGuides === undefined || (Array.isArray(value.layoutGuides) && value.layoutGuides.length <= 32 && value.layoutGuides.every(isLayoutGuide)));
}

export function isProjectDocument(value: unknown): value is Project {
  if (!isRecord(value) || !hasText(value.id, 256) || !hasText(value.name, 500) || !finite(value.updatedAt, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.slides) || value.slides.length < 1 || value.slides.length > MAX_PROJECT_PAGES || !value.slides.every(isSlide)) return false;
  if (value.deletedPages !== undefined && (!Array.isArray(value.deletedPages) || !value.deletedPages.every(entry =>
    isRecord(entry) && isSlide(entry.page) && finite(entry.index, 0, MAX_PROJECT_PAGES - 1) &&
    Number.isInteger(entry.index) && finite(entry.deletedAt, 0, Number.MAX_SAFE_INTEGER)))) return false;
  if (value.typography !== undefined && (!Array.isArray(value.typography) || value.typography.length > 128 ||
    !value.typography.every(item => isRecord(item) && hasText(item.name,80) && isRecord(item.style)
      && hasText(item.style.fontFamily,128) && finite(item.style.fontSize,1,10000) && finite(item.style.fontWeight,1,1000)
      && finite(item.style.lineHeight,0.1,20) && finite(item.style.letterSpacing,-1000,1000) && optionalBoolean(item.style,"italic")
      && Object.keys(item.style).every(key => ["fontFamily","fontSize","fontWeight","lineHeight","letterSpacing","italic"].includes(key))))) return false;
  if (value.fonts !== undefined && (!Array.isArray(value.fonts) || value.fonts.length > 64 ||
    !value.fonts.every(font => isRecord(font) && hasText(font.family, 128) && hasText(font.assetId, 256)))) return false;
  if (value.variableMode !== undefined && value.variableMode !== "default" && value.variableMode !== "alternate") return false;
  if (value.variables !== undefined && (!Array.isArray(value.variables) || value.variables.length > 128 ||
    !value.variables.every(variable => isRecord(variable) && hasText(variable.id, 256) && hasText(variable.name, 80) &&
      (variable.kind === "color" ? [variable.default, variable.alternate].every(color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))
        : variable.kind === "spacing" && finite(variable.default, 0, 10_000) && finite(variable.alternate, 0, 10_000))))) return false;
  if (value.components !== undefined && (!Array.isArray(value.components) || value.components.length > 64 ||
    !value.components.every(component => isRecord(component) && hasText(component.id, 256) && hasText(component.name, 80) &&
      ["mainId","publishedBy","revision"].every(key => component[key]===undefined || hasText(component[key],256)) &&
      Array.isArray(component.variants) && component.variants.length <= 24 && component.variants.every(variant =>
        isRecord(variant) && hasText(variant.id, 256) && hasText(variant.name, 80) && finite(variant.width, 1, 100_000) &&
        finite(variant.height, 1, 100_000) && Array.isArray(variant.layers) && variant.layers.length <= 1000 && variant.layers.every(isLayer))))) return false;
  if (!isRecord(value.brand)) return false;
  const brand=value.brand;
  if ([brand.primaryLogo,brand.secondaryLogo,brand.headingFont,brand.captionFont,brand.handle,brand.name]
    .some(v=>v!==undefined && !hasText(v,256))) return false;
  if ([brand.margin,brand.spacing].some(v=>v!==undefined && !finite(v,0,1000))) return false;
  if (brand.brandTemplates!==undefined && (!Array.isArray(brand.brandTemplates) ||
    brand.brandTemplates.length>20 || !brand.brandTemplates.every(isSlide))) return false;
  if (brand.watermarkPreset!==undefined && !isSlide({...value.slides[0],watermark:brand.watermarkPreset})) return false;
  if ( !hasText(value.brand.logoLight, 2_000_000) || !hasText(value.brand.logoDark, 2_000_000)
    || !hasText(value.brand.defaultFont, 128) || !Array.isArray(value.brand.palette) || value.brand.palette.length > 128
    || !value.brand.palette.every((color) => hasText(color, 32))
    || (value.brand.namedColors !== undefined && (!Array.isArray(value.brand.namedColors) || value.brand.namedColors.length > 128
      || !value.brand.namedColors.every(item => isRecord(item) && hasText(item.name, 80) && hasText(item.color, 32))))) return false;
  return value.comments === undefined || (Array.isArray(value.comments) && value.comments.length <= 10_000
    && value.comments.every((comment) => isRecord(comment) && hasText(comment.id, 256) && hasText(comment.slideId, 256) && hasText(comment.body, 20_000) && finite(comment.createdAt, 0, Number.MAX_SAFE_INTEGER)));
}
