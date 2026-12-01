/** Logo files the bill PDF can draw: PNG and JPEG, checked by their first bytes, not the file name. */
export type LogoType = "png" | "jpeg";

export const LOGO_MAX_BYTES = 500 * 1024;

export function sniffImage(bytes: Uint8Array): LogoType | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  return null;
}

export const LOGO_MIME: Record<LogoType, string> = { png: "image/png", jpeg: "image/jpeg" };
