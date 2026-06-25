import { identiconModel } from "./identicon.js";

// Generative avatars. All are deterministic from a seed (the public key), with an
// optional accent hue the user can pick. Nothing is uploaded - the whole avatar
// is reproduced from the seed + a tiny config, so it stays privacy-preserving.

export type AvatarStyle = "grid" | "gradient" | "rings" | "initials";
export const AVATAR_STYLES: AvatarStyle[] = ["grid", "gradient", "rings", "initials"];

export interface AvatarConfig { style?: AvatarStyle; accent?: number; label?: string; }

function hashNum(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

function hueOf(seed: string, accent?: number): number {
  if (accent != null && accent >= 0) return accent % 360;
  return hashNum(seed) % 360;
}

function initialsOf(label?: string): string {
  if (!label) return "·";
  const clean = label.replace(/^@/, "");
  const parts = clean.split(/[.\-_ ]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function avatarSvg(seed: string, cfg: AvatarConfig = {}, size = 40): string {
  const style = cfg.style ?? "grid";
  const hue = hueOf(seed, cfg.accent);
  const h2 = (hue + 40) % 360;

  if (style === "gradient") {
    const id = "g" + (hashNum(seed) % 100000);
    const angle = hashNum(seed + "a") % 360;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
      <defs><linearGradient id="${id}" gradientTransform="rotate(${angle} .5 .5)">
        <stop offset="0" stop-color="hsl(${hue} 62% 58%)"/><stop offset="1" stop-color="hsl(${h2} 55% 40%)"/>
      </linearGradient></defs>
      <rect width="64" height="64" rx="16" fill="url(#${id})"/>
      <circle cx="${20 + hashNum(seed + "x") % 24}" cy="${18 + hashNum(seed + "y") % 22}" r="14" fill="hsl(${h2} 70% 70%)" opacity="0.35"/>
    </svg>`;
  }

  if (style === "rings") {
    const bg = `hsl(${hue} 28% 14%)`;
    let rings = "";
    for (let i = 4; i >= 1; i--) {
      const r = i * 7;
      const light = 30 + i * 9;
      rings += `<circle cx="32" cy="32" r="${r}" fill="none" stroke="hsl(${hue} 60% ${light}%)" stroke-width="3.2" opacity="${0.45 + i * 0.12}"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/>${rings}<circle cx="32" cy="32" r="3.5" fill="hsl(${hue} 70% 72%)"/></svg>`;
  }

  if (style === "initials") {
    const bg = `hsl(${hue} 46% 30%)`;
    const fg = `hsl(${hue} 60% 92%)`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="16" fill="${bg}"/>
      <text x="32" y="33" font-family="Satoshi, system-ui, sans-serif" font-size="26" font-weight="700" fill="${fg}" text-anchor="middle" dominant-baseline="central">${initialsOf(cfg.label)}</text>
    </svg>`;
  }

  // grid (default): mirrored identicon recolored to the accent hue
  const { cells } = identiconModel(seed);
  const fg = `hsl(${hue} 52% 60%)`;
  const bg = `hsl(${hue} 30% 15%)`;
  const unit = 64 / 5;
  let rects = "";
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    rects += `<rect x="${(i % 5) * unit}" y="${Math.floor(i / 5) * unit}" width="${unit}" height="${unit}" fill="${fg}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/>${rects}</svg>`;
}

export function avatarUri(seed: string, cfg: AvatarConfig = {}, size = 40): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(avatarSvg(seed, cfg, size));
}
