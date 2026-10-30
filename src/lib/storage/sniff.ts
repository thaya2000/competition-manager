/** Server-side content sniffing for uploads: the browser-supplied MIME type is never trusted. */
export type ImageKind = "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml";

export function sniffImage(buf: Buffer): ImageKind | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  const head = buf.toString("utf8", 0, Math.min(buf.length, 2048)).trimStart().toLowerCase();
  if ((head.startsWith("<?xml") || head.startsWith("<svg")) && head.includes("<svg")) return "image/svg+xml";
  return null;
}

/** SVG can carry script; reject anything active. */
export function svgIsInert(svg: string): boolean {
  return !/<script|<foreignobject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object/i.test(svg);
}

/** True when the bytes really are the declared image type (and SVGs are inert). */
export function imageMatches(buf: Buffer, declared: string): boolean {
  const kind = sniffImage(buf);
  if (!kind || kind !== declared) return false;
  return kind !== "image/svg+xml" || svgIsInert(buf.toString("utf8"));
}
