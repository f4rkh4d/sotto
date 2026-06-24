// Deterministic identicon derived from a user's public key. A 5x5 grid is
// mirrored across the vertical axis (GitHub-style). Pure and synchronous so it
// can be unit-tested without libsodium.

function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// A small palette of desaturated, premium hues that read well on charcoal.
const HUES = [158, 200, 222, 28, 340, 188];

export interface Identicon { cells: boolean[]; hue: number; }

/** Compute the identicon model: 25 booleans (5x5, left-mirrored) + a hue. */
export function identiconModel(seed: string): Identicon {
  const h = fnv1a(seed);
  const hue = HUES[h % HUES.length];
  const cells: boolean[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const mcol = col < 3 ? col : 4 - col; // mirror
      const bit = (fnv1a(seed + ":" + row + ":" + mcol) >>> (mcol + row)) & 1;
      cells.push(bit === 1);
    }
  }
  return { cells, hue };
}

/** Render the identicon as a standalone SVG string. */
export function identiconSvg(seed: string, size = 40): string {
  const { cells, hue } = identiconModel(seed);
  const unit = size / 5;
  const fg = `hsl(${hue} 52% 60%)`;
  const bg = `hsl(${hue} 30% 16%)`;
  let rects = "";
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const x = (i % 5) * unit;
    const y = Math.floor(i / 5) * unit;
    rects += `<rect x="${x}" y="${y}" width="${unit}" height="${unit}" fill="${fg}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${bg}"/>${rects}</svg>`;
}

/** SVG as a data URI, suitable for an <img src> or CSS background. */
export function identiconUri(seed: string, size = 40): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(identiconSvg(seed, size));
}
