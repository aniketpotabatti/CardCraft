export type PdfPage = {jpeg: Blob; pixelWidth: number; pixelHeight: number; width: number; height: number};

export function makePdf(pages: PdfPage[]) {
  if (!pages.length) throw new Error("Choose at least one page.");
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets = [0];
  let length = 0;
  const append = (part: string | Blob) => {
    const data = typeof part === "string" ? encoder.encode(part) : part;
    length += data instanceof Blob ? data.size : data.byteLength;
    parts.push(data);
  };
  function object(content: string, binary?: Blob) {
    offsets.push(length);
    append(`${offsets.length - 1} 0 obj\n${content}`);
    if (binary) { append(binary); append("\nendstream"); }
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const kids=pages.map((_,i)=>`${3+i*3} 0 R`).join(" ");
  object(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  for (const [i,page] of pages.entries()) {
    const {jpeg,pixelWidth,pixelHeight}=page;
    const width=page.width*.75, height=page.height*.75;
    const image=4+i*3;
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Art ${image} 0 R >> >> /Contents ${image+1} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg);
    const commands = `q ${width} 0 0 ${height} 0 0 cm /Art Do Q\n`;
    object(`<< /Length ${commands.length} >>\nstream\n${commands}endstream`);
  }
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Root 1 0 R /Size ${offsets.length} >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
