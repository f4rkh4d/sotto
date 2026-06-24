// Theme catalogue. Each theme is a set of swatches for the picker; the actual
// CSS variables live in styles.css under [data-theme="id"]. We only persist the
// id and reflect it onto <html data-theme>.

export interface Theme {
  id: string;
  name: string;
  scheme: "dark" | "light";
  swatch: { bg: string; panel: string; accent: string };
}

export const THEMES: Theme[] = [
  { id: "charcoal", name: "Charcoal", scheme: "dark", swatch: { bg: "#0b0b0d", panel: "#16161a", accent: "#46b88a" } },
  { id: "midnight", name: "Midnight", scheme: "dark", swatch: { bg: "#0a0d14", panel: "#141a26", accent: "#5b9df0" } },
  { id: "plum", name: "Plum", scheme: "dark", swatch: { bg: "#100a10", panel: "#1d141e", accent: "#c77dbb" } },
  { id: "terminal", name: "Terminal", scheme: "dark", swatch: { bg: "#070807", panel: "#0f140f", accent: "#5fdd8f" } },
  { id: "mist", name: "Mist", scheme: "light", swatch: { bg: "#f6f7f8", panel: "#ffffff", accent: "#1f9d6b" } },
  { id: "sand", name: "Sand", scheme: "light", swatch: { bg: "#f5f1ea", panel: "#fffdf9", accent: "#c2632f" } }
];

const KEY = "sotto.theme";
const DEFAULT = "charcoal";

export function loadThemeId(): string {
  try { return localStorage.getItem(KEY) || DEFAULT; } catch { return DEFAULT; }
}

export function applyTheme(id: string): void {
  const theme = THEMES.find(t => t.id === id) ?? THEMES[0];
  document.documentElement.setAttribute("data-theme", theme.id);
  try { localStorage.setItem(KEY, theme.id); } catch { /* storage unavailable */ }
}
