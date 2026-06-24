// Read a picked image, downscale it on a canvas, and return raw bytes ready to
// be sealed. Downscaling caps the payload so it fits comfortably over the WS
// channel and keeps groups cheap.

export const MAX_DIM = 1280;
export const MAX_BYTES = 4 * 1024 * 1024;

/** Scale (w,h) so the longest side is at most maxDim, preserving aspect. */
export function scaledDimensions(w: number, h: number, maxDim = MAX_DIM): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= maxDim) return { w, h };
  const k = maxDim / longest;
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

export interface EncodedImage { bytes: Uint8Array; mime: string; width: number; height: number; }

export async function fileToEncodedImage(file: File): Promise<EncodedImage> {
  if (!file.type.startsWith("image/")) throw new Error("Not an image");
  const bitmap = await createImageBitmap(file);
  const { w, h } = scaledDimensions(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const mime = "image/webp";
  const blob: Blob = await new Promise((res, rej) =>
    canvas.toBlob(b => b ? res(b) : rej(new Error("encode failed")), mime, 0.82));
  if (blob.size > MAX_BYTES) throw new Error("Image too large after compression");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mime, width: w, height: h };
}

export function bytesToObjectUrl(bytes: Uint8Array, mime: string): string {
  return URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: mime }));
}
