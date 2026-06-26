// Generic attachments (video + arbitrary files). Images keep their own
// downscaling path in image.ts. The WS channel caps payloads at 8MB; we leave
// headroom for the base64 + crypto overhead.

export const MAX_ATTACH_BYTES = 6 * 1024 * 1024;

export interface PickedAttachment {
  kind: "image" | "video" | "file";
  bytes: Uint8Array;
  mime: string;
  name: string;
  size: number;
}

export function attachmentKind(mime: string): "image" | "video" | "file" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return "file";
}

export async function readAttachment(file: File): Promise<PickedAttachment> {
  if (file.size > MAX_ATTACH_BYTES) throw new Error(`File too large (max ${Math.floor(MAX_ATTACH_BYTES / 1024 / 1024)}MB).`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { kind: attachmentKind(file.type), bytes, mime: file.type || "application/octet-stream", name: file.name || "file", size: file.size };
}

// Pack a filename together with the bytes so the name stays end-to-end encrypted
// (sealed alongside the content, never sent in cleartext). Layout:
// [2-byte big-endian name length][utf8 name][file bytes].
export function packNamed(name: string, bytes: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name);
  const out = new Uint8Array(2 + nameBytes.length + bytes.length);
  out[0] = (nameBytes.length >> 8) & 0xff;
  out[1] = nameBytes.length & 0xff;
  out.set(nameBytes, 2);
  out.set(bytes, 2 + nameBytes.length);
  return out;
}

export function unpackNamed(packed: Uint8Array): { name: string; bytes: Uint8Array } {
  const nameLen = (packed[0] << 8) | packed[1];
  const name = new TextDecoder().decode(packed.subarray(2, 2 + nameLen));
  const bytes = packed.subarray(2 + nameLen);
  return { name, bytes };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
