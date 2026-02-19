import type { BlobData } from "./gpu/pipelines/blobs";

export interface Palette {
  name: string;
  colors: [number, number, number][];
}

export const PALETTES: Palette[] = [
  { name: "sunset", colors: [[0.95,0.45,0.25],[0.85,0.2,0.4],[0.55,0.15,0.5],[0.98,0.7,0.3],[0.3,0.1,0.35]] },
  { name: "ocean", colors: [[0.05,0.3,0.6],[0.1,0.55,0.65],[0.02,0.15,0.4],[0.2,0.7,0.75],[0.08,0.08,0.25]] },
  { name: "aurora", colors: [[0.1,0.8,0.5],[0.2,0.4,0.8],[0.5,0.15,0.7],[0.05,0.6,0.7],[0.02,0.08,0.15]] },
  { name: "ember", colors: [[0.9,0.3,0.05],[0.95,0.6,0.1],[0.7,0.1,0.05],[1.0,0.85,0.2],[0.2,0.05,0.02]] },
  { name: "frost", colors: [[0.7,0.85,0.95],[0.4,0.6,0.85],[0.9,0.92,0.98],[0.2,0.35,0.6],[0.85,0.9,0.92]] },
  { name: "neon", colors: [[1.0,0.1,0.5],[0.1,0.3,1.0],[0.2,1.0,0.4],[0.9,0.0,1.0],[0.0,0.1,0.15]] },
  { name: "earth", colors: [[0.55,0.35,0.2],[0.3,0.5,0.25],[0.85,0.8,0.65],[0.15,0.3,0.15],[0.4,0.25,0.12]] },
  { name: "midnight", colors: [[0.08,0.05,0.2],[0.15,0.08,0.35],[0.05,0.1,0.25],[0.25,0.1,0.4],[0.02,0.02,0.08]] },
];

export const GRAIN_TYPES = ["fine", "medium", "coarse", "stipple", "halftone"] as const;

// --- Layer ---
export interface Layer {
  name: string;
  blobs: BlobData[];
  blurIterations: number;
  opacity: number;
  visible: boolean;
}

// --- App State ---
export interface AppState {
  layers: Layer[];
  activeLayer: number;
  grain: number;
  grainType: number;
  grainSeed: number;
  blendMode: number;
  goo: number;
  colorSpace: number; // 0=sRGB, 1=OKLab
  editMode: boolean;
  selectedBlob: number;
  currentPalette: number;
}

// --- History ---
export interface History {
  entries: AppState[];
  index: number;
}

function cloneBlob(b: BlobData): BlobData { return { ...b }; }
function cloneLayer(l: Layer): Layer {
  return { ...l, blobs: l.blobs.map(cloneBlob) };
}
function cloneState(s: AppState): AppState {
  return { ...s, layers: s.layers.map(cloneLayer) };
}

export function createHistory(initial: AppState): History {
  return { entries: [cloneState(initial)], index: 0 };
}
export function pushHistory(h: History, state: AppState): void {
  h.entries = h.entries.slice(0, h.index + 1);
  h.entries.push(cloneState(state));
  if (h.entries.length > 10) h.entries.shift();
  h.index = h.entries.length - 1;
}
export function undoHistory(h: History): AppState | null {
  if (h.index <= 0) return null;
  h.index--;
  return cloneState(h.entries[h.index]);
}
export function redoHistory(h: History): AppState | null {
  if (h.index >= h.entries.length - 1) return null;
  h.index++;
  return cloneState(h.entries[h.index]);
}
export function canUndo(h: History): boolean { return h.index > 0; }
export function canRedo(h: History): boolean { return h.index < h.entries.length - 1; }

// --- Helpers ---
export function getActiveBlobs(state: AppState): BlobData[] {
  const layer = state.layers[state.activeLayer];
  return layer ? layer.blobs : [];
}

export function createDefaultBlob(color?: [number, number, number]): BlobData {
  const c = color ?? [Math.random(), Math.random(), Math.random()];
  return {
    x: 0.2 + Math.random() * 0.6,
    y: 0.2 + Math.random() * 0.6,
    radius: 0.2 + Math.random() * 0.3,
    noiseAmount: 0.04,
    r: c[0], g: c[1], b: c[2],
    noiseScale: 3.0,
    shape: 0,
    aspect: 1.0,
    rotation: 0,
    innerRadius: 0.5,
  };
}

export function createInitialState(): AppState {
  const palette = PALETTES[0];
  return {
    layers: [
      {
        name: "layer 1",
        blobs: generateBlobs(palette),
        blurIterations: 8,
        opacity: 1.0,
        visible: true,
      },
    ],
    activeLayer: 0,
    grain: 0.03,
    grainType: 0,
    grainSeed: Math.random() * 1000,
    blendMode: 0,
    goo: 0.15,
    colorSpace: 1, // default to OKLab
    editMode: false,
    selectedBlob: -1,
    currentPalette: 0,
  };
}

export function generateBlobs(palette: Palette): BlobData[] {
  const count = 3 + Math.floor(Math.random() * 8);
  return Array.from({ length: count }, (_, i) => {
    const color = palette.colors[i % palette.colors.length];
    return {
      x: 0.1 + Math.random() * 0.8,
      y: 0.1 + Math.random() * 0.8,
      radius: 0.15 + Math.random() * 0.4,
      noiseAmount: 0.02 + Math.random() * 0.06,
      r: color[0], g: color[1], b: color[2],
      noiseScale: 2.0 + Math.random() * 3.0,
      shape: 0, aspect: 1.0, rotation: 0, innerRadius: 0.5,
    };
  });
}

export function generateRandomBlobs(): BlobData[] {
  const count = 3 + Math.floor(Math.random() * 8);
  return Array.from({ length: count }, () => ({
    x: 0.1 + Math.random() * 0.8,
    y: 0.1 + Math.random() * 0.8,
    radius: 0.15 + Math.random() * 0.4,
    noiseAmount: 0.02 + Math.random() * 0.06,
    r: Math.random(), g: Math.random(), b: Math.random(),
    noiseScale: 2.0 + Math.random() * 3.0,
    shape: 0, aspect: 1.0, rotation: 0, innerRadius: 0.5,
  }));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.substring(0, 2), 16) / 255, parseInt(h.substring(2, 4), 16) / 255, parseInt(h.substring(4, 6), 16) / 255];
}
