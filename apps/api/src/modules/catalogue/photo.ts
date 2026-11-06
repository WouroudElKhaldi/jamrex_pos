/** Image types a product photo may be, recognised by their first bytes (never by the name or header). */
export type PhotoType = "webp" | "jpg" | "png";

export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;

export function sniffPhoto(buf: Buffer): PhotoType | null {
  if (buf.length < 12) return null;
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
}
