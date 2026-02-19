export type HarmonyType =
  | "complementary"
  | "triadic"
  | "analogous"
  | "split-complementary"
  | "tetradic"
  | "monochromatic";

export const HARMONY_TYPES: HarmonyType[] = [
  "analogous",
  "complementary",
  "triadic",
  "split-complementary",
  "tetradic",
  "monochromatic",
];

// HSL <-> RGB conversions (all values 0-1 except hue which is 0-360)

export function hslToRgb(
  h: number,
  s: number,
  l: number
): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;

  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }

  return [r + m, g + m, b + m];
}

export function rgbToHsl(
  r: number,
  g: number,
  b: number
): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;

  return [h, s, l];
}

export function generateHarmony(
  baseHue: number,
  type: HarmonyType,
  count: number = 5
): [number, number, number][] {
  const hues = getHarmonyHues(baseHue, type);
  const colors: [number, number, number][] = [];

  for (let i = 0; i < count; i++) {
    const hue = hues[i % hues.length];
    // Vary saturation and lightness for richness
    const s = 0.5 + Math.random() * 0.4;
    const l = 0.25 + Math.random() * 0.45;
    colors.push(hslToRgb(hue, s, l));
  }

  return colors;
}

function getHarmonyHues(base: number, type: HarmonyType): number[] {
  switch (type) {
    case "complementary":
      return [base, base + 180];
    case "triadic":
      return [base, base + 120, base + 240];
    case "analogous":
      return [base - 30, base - 15, base, base + 15, base + 30];
    case "split-complementary":
      return [base, base + 150, base + 210];
    case "tetradic":
      return [base, base + 90, base + 180, base + 270];
    case "monochromatic":
      return [base, base, base, base, base]; // same hue, varied s/l
  }
}
