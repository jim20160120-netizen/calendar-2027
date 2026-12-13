// Each month's colours come from the big month number printed on its image.
export const NUMBER_BOX = { desktop: [2330, 310, 170, 120], mobile: [540, 740, 75, 55] };
const BASE = [11, 13, 24]; // page background #0b0d18
const FALLBACK = [160, 180, 255];

// rgba: canvas ImageData.data. Average of the most saturated 20% of the light pixels.
export function pickAccent(rgba) {
  const light = [];
  for (let p = 0; p < rgba.length; p += 4) {
    const r = rgba[p] / 255, g = rgba[p + 1] / 255, b = rgba[p + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (l <= 0.45) continue;
    const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    light.push([s, rgba[p], rgba[p + 1], rgba[p + 2]]);
  }
  if (!light.length) return FALLBACK;
  light.sort((a, b) => b[0] - a[0]);
  const top = light.slice(0, Math.max(1, Math.round(light.length * 0.2)));
  return [1, 2, 3].map(i => Math.round(top.reduce((sum, px) => sum + px[i], 0) / top.length));
}

export function themeVars([r, g, b]) {
  const panel = [r, g, b].map((c, i) => Math.round(c * 0.12 + BASE[i] * 0.88));
  return {
    '--accent': `rgb(${r},${g},${b})`,
    '--accent-soft': `rgba(${r},${g},${b},0.18)`,
    '--panel': `rgb(${panel})`,
  };
}
