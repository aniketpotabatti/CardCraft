import { coverCrop } from "../../lib/crop";
import { watermarkBox } from "../../lib/svg-raster";
import { useMemo } from "react";
import { renderCrop } from "../canvas/image-edit";
import { adjustedImage } from "../canvas/paint-rendering";
import { useHtmlImage } from "../canvas/use-html-image";
import type { ImageLayer } from "../../model/types";
import { layoutText, styled } from "../../model/typography";
import { hasShadow } from "../../model/types";
import { vectorPath } from "../../model/drawing";
import { frameAncestors, frameTransform, isFrame, orderedLayers } from "../../model/frames";
import type { CSSProperties, ReactNode } from "react";
import type { Layer, Slide, TextLayer } from "../../model/types";
import { imageSlots as getImageSlots } from "../../model/layouts";
import { useId } from "react";
import { useEditorStore } from "../../model/store";

interface SlidePreviewProps {
  review?: boolean;
  assetsOverride?: Record<string, { url: string }>;
  slide: Slide;
  className?: string;
  style?: CSSProperties;
  emptyImageSlots?: boolean;
  footer?: ReactNode;
}

function textLines(layer: TextLayer, slideWidth: number) {
  const text = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  const maxChars = Math.max(8, Math.floor((layer.width / slideWidth * 320) / Math.max(4, layer.fontSize / slideWidth * 320 * 0.56)));
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && candidate.length > maxChars) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    lines.push(line);
  }
  return lines.slice(0, 8);
}

function PreviewLayer({ layer, slide, assets, review }: { review?:boolean; layer: Layer; slide: Slide; assets: Record<string, { url: string }> }) {
  if (layer.type === "shape" && layer.isMask) return null;
  const transform = layer.flipX || layer.flipY ? `translate(${layer.flipX ? 2 * layer.x + layer.width : 0} ${layer.flipY ? 2 * layer.y + ("height" in layer ? layer.height : layer.fontSize * layer.lineHeight) : 0}) scale(${layer.flipX ? -1 : 1} ${layer.flipY ? -1 : 1})` : undefined;
  if (layer.type === "shape") {
    const shadowId = `preview-shape-shadow-${slide.id}-${layer.id}`;
    const path = vectorPath(layer);
    const shadowDefinition = hasShadow(layer) ? <defs><filter id={shadowId} x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx={layer.shadowOffsetX ?? 0} dy={layer.shadowOffsetY ?? (layer.shadow ?? 0) * 0.35} stdDeviation={(layer.shadow ?? 0) / 2} floodColor={layer.shadowColor ?? "#000000"} floodOpacity={layer.shadowOpacity ?? 0.32} /></filter></defs> : null;
    if (path) return <g transform={transform}>{shadowDefinition}<path filter={hasShadow(layer) ? `url(#${shadowId})` : undefined} transform={`translate(${layer.x} ${layer.y}) rotate(${layer.rotation})`} d={path}
      fill={layer.fillVisible === false ? "none" : layer.fill} fillOpacity={layer.fillOpacity ?? 1} opacity={layer.opacity ?? 1}
      stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeOpacity={layer.strokeOpacity ?? 1} strokeWidth={layer.strokeWidth ?? 0} strokeLinecap="round" strokeLinejoin="round" /></g>;
    const paintShape = (color: string, opacity: number, key: string) => layer.shape === "ellipse"
      ? <ellipse key={key} cx={layer.x + layer.width / 2} cy={layer.y + layer.height / 2} rx={layer.width / 2} ry={layer.height / 2} fill={color} fillOpacity={opacity} opacity={layer.opacity ?? 1} />
      : <rect key={key} x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} fill={color} fillOpacity={opacity} opacity={layer.opacity ?? 1} />;
    const center = layer.shape === "ellipse";
    const pivotX = center ? layer.x + layer.width / 2 : layer.x;
    const pivotY = center ? layer.y + layer.height / 2 : layer.y;
    const primitiveTransform = [layer.rotation ? `rotate(${layer.rotation} ${pivotX} ${pivotY})` : undefined, transform].filter(Boolean).join(" ");
    return <g transform={primitiveTransform || undefined}>
      {shadowDefinition}
      {(layer.additionalFills ?? []).filter((paint) => paint.visible).map((paint) => paintShape(paint.color, paint.opacity, paint.id))}
      {layer.shape === "ellipse" ? (
        <ellipse cx={layer.x + layer.width / 2} cy={layer.y + layer.height / 2} rx={layer.width / 2} ry={layer.height / 2} fill={layer.fill} fillOpacity={layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1} opacity={layer.opacity ?? 1} stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeOpacity={layer.strokeOpacity ?? 1} strokeWidth={layer.strokeWidth ?? 0} filter={hasShadow(layer) ? `url(#${shadowId})` : undefined} />
      ) : (
        <rect x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} fill={layer.fill} fillOpacity={layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1} opacity={layer.opacity ?? 1} stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeOpacity={layer.strokeOpacity ?? 1} strokeWidth={layer.strokeWidth ?? 0} filter={hasShadow(layer) ? `url(#${shadowId})` : undefined} />
      )}
    </g>;
  }
  if (layer.type === "image") {
    const url = assets[layer.assetId]?.url;
    if (url) return <g transform={transform}>
      <defs><clipPath id={`preview-image-clip-${slide.id}-${layer.id}`}><rect x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} /></clipPath>{hasShadow(layer) ? <filter id={`preview-image-shadow-${slide.id}-${layer.id}`} x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx={layer.shadowOffsetX ?? 0} dy={layer.shadowOffsetY ?? (layer.shadow ?? 0) * 0.35} stdDeviation={(layer.shadow ?? 0) / 2} floodColor={layer.shadowColor ?? "#000000"} floodOpacity={layer.shadowOpacity ?? 0.32} /></filter> : null}</defs>
        <PreviewBitmap layer={layer} url={url} x={layer.x} y={layer.y} width={layer.width} height={layer.height} preserveAspectRatio="none" opacity={layer.opacity} clipPath={`url(#preview-image-clip-${slide.id}-${layer.id})`} filter={hasShadow(layer) ? `url(#preview-image-shadow-${slide.id}-${layer.id})` : undefined} />
        {layer.stroke && (layer.strokeWidth ?? 0) > 0 && <rect x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} fill="none" stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeOpacity={layer.strokeOpacity ?? 1} strokeWidth={layer.strokeWidth} />}
    </g>;
    return (
      <g transform={transform}>
        <rect x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} fill="#94a3b8" opacity="0.45" />
        <path d={`M ${layer.x} ${layer.y + layer.height} L ${layer.x + layer.width * 0.38} ${layer.y + layer.height * 0.42} L ${layer.x + layer.width * 0.62} ${layer.y + layer.height * 0.67} L ${layer.x + layer.width} ${layer.y + layer.height * 0.2} L ${layer.x + layer.width} ${layer.y + layer.height} Z`} fill="#cbd5e1" opacity="0.45" />
        <circle cx={layer.x + layer.width * 0.76} cy={layer.y + layer.height * 0.25} r={Math.min(layer.width, layer.height) * 0.07} fill="#f8fafc" opacity="0.55" />
        {layer.stroke && (layer.strokeWidth ?? 0) > 0 && <rect x={layer.x} y={layer.y} width={layer.width} height={layer.height} rx={layer.cornerRadius} fill="none" stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeOpacity={layer.strokeOpacity ?? 1} strokeWidth={layer.strokeWidth} />}
      </g>
    );
  }
  if (review || styled(layer)) return <g transform={transform} opacity={layer.opacity}>
    <g transform={`translate(${layer.x} ${layer.y}) rotate(${layer.rotation})`}>
      {layoutText(layer).runs.map((run,index) => <g key={index} transform={`translate(${run.x} ${run.y}) rotate(${run.angle*180/Math.PI})`}>
        {run.highlight && <rect y={-run.size*.86} width={run.width} height={run.size*1.1} fill={run.highlight}/>}
        <text xmlSpace="preserve" fill={run.color ?? layer.color} fillOpacity={layer.fillVisible === false ? 0 : layer.fillOpacity}
          stroke={layer.strokeVisible === false ? undefined : layer.stroke} strokeWidth={layer.strokeWidth}
          fontSize={run.size} fontFamily={layer.fontFamily} fontWeight={run.weight}
          fontStyle={layer.italic ? "italic" : undefined} letterSpacing={layer.letterSpacing}>{run.text}</text>
      </g>)}
    </g>
  </g>;
  const lines = textLines(layer, slide.width);
  const fontSize = Math.max(14, layer.fontSize);
  const lineStep = fontSize * layer.lineHeight;
  const anchor = layer.align === "center" ? "middle" : layer.align === "right" ? "end" : "start";
  const x = layer.align === "center" ? layer.x + layer.width / 2 : layer.align === "right" ? layer.x + layer.width : layer.x;
  const textShadowId = `preview-text-shadow-${slide.id}-${layer.id}`;
  return (
    <g transform={transform}>
    {hasShadow(layer) ? <defs><filter id={textShadowId} x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx={layer.shadowOffsetX ?? 0} dy={layer.shadowOffsetY ?? (layer.shadow ?? 0) * 0.35} stdDeviation={(layer.shadow ?? 0) / 2} floodColor={layer.shadowColor ?? "#000000"} floodOpacity={layer.shadowOpacity ?? 0.32} /></filter></defs> : null}
    {(layer.additionalFills ?? []).filter((paint) => paint.visible).map((paint) => <text key={paint.id} x={x} y={layer.y + fontSize} fill={paint.color} fillOpacity={paint.opacity} opacity={layer.opacity} textAnchor={anchor} fontFamily={layer.fontFamily} fontSize={fontSize} fontWeight={layer.fontWeight} fontStyle={layer.italic ? "italic" : undefined} letterSpacing={layer.letterSpacing}>{lines.map((line, index) => <tspan key={index} x={x} dy={index === 0 ? 0 : lineStep}>{line}</tspan>)}</text>)}
    <text
      x={x}
      y={layer.y + fontSize}
      fill={layer.color}
      fillOpacity={layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1}
      stroke={layer.strokeVisible === false ? undefined : layer.stroke}
      strokeOpacity={layer.strokeOpacity ?? 1}
      strokeWidth={layer.strokeWidth ?? 0}
      opacity={layer.opacity}
      textAnchor={anchor}
      fontFamily={layer.fontFamily}
      fontSize={fontSize}
      fontWeight={layer.fontWeight}
      fontStyle={layer.italic ? "italic" : undefined}
      letterSpacing={layer.letterSpacing}
      filter={hasShadow(layer) ? `url(#${textShadowId})` : undefined}
    >
      {lines.map((line, index) => <tspan key={index} x={x} dy={index === 0 ? 0 : lineStep}>{line}</tspan>)}
    </text>
    </g>
  );
}

export function SlidePreview({ review, slide, className = "", style, emptyImageSlots = false, footer, assetsOverride }: SlidePreviewProps) {
  const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
  const liveAssets = useEditorStore((state) => state.assets);
  const assets = assetsOverride ?? liveAssets;
  const background = slide.background.kind === "solid" ? slide.background.color : slide.background.kind === "gradient" ? `url(#preview-gradient-${slide.id})` : "#27272a";
  const slots = emptyImageSlots ? getImageSlots(slide) : [];
  const imageSlots = emptyImageSlots
    ? Array.from({ length: slots.length }, (_, index) => index)
    : [];

  const clipPrefix = useId();
  return (
    <div className={`relative overflow-hidden rounded-md bg-black/10 ${className}`} style={style}>
      <svg viewBox={`0 0 ${slide.width} ${slide.height}`} className="block size-full" role="img" aria-label="Slide design preview" preserveAspectRatio="xMidYMid meet">
        <defs>
          {slide.layers.filter(isFrame).filter(frame => frame.clipContent).map(frame => {
            const transform = frameTransform(frame).toString();
            const path = frame.isMask ? vectorPath(frame) : undefined;
            return <clipPath key={frame.id} id={clipPrefix + frame.id}>
              {path ? <path d={path} transform={transform} /> : frame.isMask && frame.shape === "ellipse"
                ? <ellipse cx={frame.width / 2} cy={frame.height / 2} rx={frame.width / 2} ry={frame.height / 2} transform={transform} />
                : <rect width={frame.width} height={frame.height} rx={frame.cornerRadius} transform={transform} />}
            </clipPath>;
          })}
          {slide.background.kind === "gradient" && (
            <linearGradient id={`preview-gradient-${slide.id}`} gradientTransform={`rotate(${slide.background.angle}, 0.5, 0.5)`}>
              <stop offset="0%" stopColor={slide.background.from} />
              <stop offset="100%" stopColor={slide.background.to} />
            </linearGradient>
          )}
          <clipPath id={`preview-clip-${slide.id}`}><rect width={slide.width} height={slide.height} /></clipPath>
          {slide.background.kind === "image" && <clipPath id={`preview-bg-clip-${slide.id}`}><rect width={slide.width} height={slide.height} /></clipPath>}
        </defs>
        <g clipPath={slide.clipContent === false ? undefined : `url(#preview-clip-${slide.id})`}>
          <g visibility={slide.backgroundVisible === false ? "hidden" : undefined}>
          <rect width={slide.width} height={slide.height} fill={background} fillOpacity={slide.background.kind === "solid" ? slide.background.opacity ?? 1 : 1} />
          {slide.background.kind === "image" && assets[slide.background.assetId]?.url && <BackgroundImage slide={slide} url={assets[slide.background.assetId].url} />}
          {slide.background.kind === "image" && slide.background.dim > 0 && <rect width={slide.width} height={slide.height} fill="#000" opacity={slide.background.dim} />}
          </g>
          {orderedLayers(slide.layers).filter(layer => layer.visible !== false && !frameAncestors(layer, byId).some(parent => parent.visible === false)).map((layer) => <g key={layer.id}>{frameAncestors(layer, byId).filter(frame => frame.clipContent).reduceRight<ReactNode>((child, frame) => <g clipPath={`url(#${clipPrefix + frame.id})`}>{child}</g>, <PreviewLayer review={review} layer={layer} slide={slide} assets={assets} />)}</g>)}
          {slide.strokeVisible !== false && slide.stroke && (slide.strokeWidth ?? 0) > 0 && <rect x={slide.strokeWidth! / 2} y={slide.strokeWidth! / 2} width={Math.max(0, slide.width - slide.strokeWidth!)} height={Math.max(0, slide.height - slide.strokeWidth!)} rx={slide.cornerRadius} fill="none" stroke={slide.stroke} strokeOpacity={slide.strokeOpacity ?? 1} strokeWidth={slide.strokeWidth} />}
          {imageSlots.map((slot) => {
            const imageLayers = slide.layers.filter((layer) => layer.type === "image");
            if (imageLayers[slot]) return null;
            const rect = slots[slot];
            if (!rect) return null;
            return <g key={`placeholder-${slot}`}>
              <rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={slide.cornerRadius} fill="#64748b" opacity="0.35" />
              <path d={`M ${rect.x} ${rect.y + rect.height} L ${rect.x + rect.width * 0.4} ${rect.y + rect.height * 0.35} L ${rect.x + rect.width * 0.62} ${rect.y + rect.height * 0.65} L ${rect.x + rect.width} ${rect.y + rect.height * 0.18} L ${rect.x + rect.width} ${rect.y + rect.height} Z`} fill="#cbd5e1" opacity="0.35" />
            </g>;
          })}
          {review && slide.watermark.enabled && <Brand slide={slide} />}
        </g>
      </svg>
      {footer}
    </div>
  );
}

function PreviewBitmap({layer,url,...props}: {layer:ImageLayer;url:string} & React.SVGProps<SVGImageElement>) {
  const image = useHtmlImage(url);
  const {adjustments,crop,cropAngle,imageMask,width,height} = layer;
  const href = useMemo(() => {
    if (!image) return url;
    const bitmap = adjustedImage(image,adjustments,1024);
    return renderCrop(bitmap,{crop,cropAngle,imageMask,width,height},512).toDataURL();
  },[image,url,adjustments,crop,cropAngle,imageMask,width,height]);
  return <image {...props} href={href}/>;
}

function BackgroundImage({slide,url}:{slide:Slide;url:string}) {
  const image=useHtmlImage(url);
  if (!image || slide.background.kind!=="image") return null;
  const crop=coverCrop(image.naturalWidth,image.naturalHeight,slide.width,slide.height,slide.background.crop ?? {x:.5,y:.5,zoom:1});
  const scale=slide.width/crop.width;
  return <g clipPath={`url(#preview-bg-clip-${slide.id})`}>
    <image href={url} x={-crop.x*scale} y={-crop.y*scale} width={image.naturalWidth*scale} height={image.naturalHeight*scale}/>
  </g>;
}

function Brand({slide}:{slide:Slide}) {
  const brand=useEditorStore(s=>s.project.brand);
  const auto=useEditorStore(s=>s.resolvedTone);
  const wm=slide.watermark;
  const light=(wm.tone==="auto"?auto:wm.tone)==="light";
  const lines=[wm.brandName?.trim(),wm.socialHandle?.trim()].filter(Boolean);
  const {x,y,w,h}=watermarkBox(slide.width,slide.height,wm.size,wm.position,lines.length?4:undefined);
  const align=wm.position==="bc"?.5:wm.position.endsWith("r")?1:0;
  return <g opacity={wm.opacity} fill={light?"white":"#111"}>
    {lines.length ? lines.map((line,i)=>{
      const bold=line===wm.brandName?.trim();
      const size=Math.min(w*(bold?.105:.073),w/((line?.length || 1)*.65));
      return <text key={i} x={x+w*align} y={y+i*w*.135+size} textAnchor={align===1?"end":align?"middle":"start"}
        fontFamily="Inter" fontWeight={bold?700:400} fontSize={size}>{line}</text>;
    }) : <image x={x} y={y} width={w} height={h} href={"data:image/svg+xml,"+encodeURIComponent(light?brand.logoLight:brand.logoDark)}/>}
  </g>;
}
