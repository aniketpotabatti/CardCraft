import type { ImageAdjustment } from "./types";

// Flood only connected border pixels matching the top-left backdrop.
function removeBackdrop(data: Uint8ClampedArray, width: number, height: number, tolerance: number) {
  const queue = new Uint32Array(width * height);
  let head = 0, tail = 0;
  const visit = (pixel: number) => {
    const i = pixel * 4;
    if (!data[i+3] || Math.max(Math.abs(data[i]-data[0]), Math.abs(data[i+1]-data[1]),
      Math.abs(data[i+2]-data[2])) > tolerance) return;
    data[i+3] = 0;
    queue[tail++] = pixel;
  };
  for (let x=0; x<width; x++) { visit(x); visit(x + width*(height-1)); }
  for (let y=0; y<height; y++) { visit(y*width); visit(y*width + width-1); }
  while (head < tail) {
    const p = queue[head++];
    if (p % width) visit(p-1);
    if (p % width < width-1) visit(p+1);
    if (p >= width) visit(p-width);
    if (p < width*(height-1)) visit(p+width);
  }
}

export function applyAdjustments({data, width, height}: Pick<ImageData,"data"|"width"|"height">,
  settings: Partial<Record<ImageAdjustment, number>>) {
  const { exposure=0, contrast=0, saturation=0, temperature=0, tint=0, highlights=0, shadows=0,
    brightness=0, vibrance=0, grain=0, vignette=0, sharpness=0, clarity=0, duotone=0, backgroundRemoval=0 } = settings;
  if (backgroundRemoval > 0) removeBackdrop(data, width, height, backgroundRemoval);
  const source = sharpness || clarity ? data.slice() : data;
  const gain = 2 ** (exposure/100);
  const dark = [27,21,79], light = [255,209,151];
  const balance = [temperature*.6,-tint*.6,-temperature*.6];
  let seed = 42;
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const i = (y*width+x)*4;
    if (!data[i+3]) continue;
    const r = source[i], g = source[i+1], b = source[i+2];
    const gray = .2126*r + .7152*g + .0722*b;
    const l = gray/255;
    const sat = 1 + (saturation + vibrance*(1-(Math.max(r,g,b)-Math.min(r,g,b))/255))/100;
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    const radius = ((x+.5)/width-.5)**2 + ((y+.5)/height-.5)**2;
    const tone = highlights*l*l + shadows*(1-l)**2 + brightness + grain*(seed/4294967296-.5)
      - vignette*radius*radius*6;
    for (let c=0; c<3; c++) {
      const k = i+c;
      const detail = (d:number) => source[k] - (source[k-4*Math.min(x,d)] + source[k+4*Math.min(width-1-x,d)]
        + source[k-4*width*Math.min(y,d)] + source[k+4*width*Math.min(height-1-y,d)])/4;
      const edges = (sharpness && sharpness*detail(1)/50) + (clarity && clarity*detail(6)/100);
      const value = (gray+(source[k]-gray)*sat)*gain;
      const result = (value-128)*(1+contrast/100)+128+tone+balance[c]+edges;
      const mapped = dark[c]+(light[c]-dark[c])*Math.min(1,Math.max(0,result/255));
      data[k] = result+(mapped-result)*Math.max(0,duotone)/100;
    }
  }
}
