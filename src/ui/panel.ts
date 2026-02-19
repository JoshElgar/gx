import {
  type AppState,
  type History,
  type Layer,
  PALETTES,
  GRAIN_TYPES,
  generateBlobs,
  generateRandomBlobs,
  createDefaultBlob,
  rgbToHex,
  hexToRgb,
  undoHistory,
  redoHistory,
  canUndo,
  canRedo,
} from "../state";
import { HARMONY_TYPES, generateHarmony, type HarmonyType } from "../colorharmony";
import { generatePaletteFromText, hasApiKey } from "../aiprompt";
import { SHAPE_TYPES } from "../gpu/pipelines/blobs";

export function createPanel(
  container: HTMLElement,
  state: AppState,
  history: History,
  onCommit: () => void,
  onExport: () => void,
  onWallpaper: () => void
): { update: (fps: number) => void } {

  function activeLayer(): Layer { return state.layers[state.activeLayer]; }
  function activeBlobs() { return activeLayer().blobs; }

  function applyState(s: AppState) {
    state.layers = s.layers.map((l) => ({ ...l, blobs: l.blobs.map((b) => ({ ...b })) }));
    state.activeLayer = s.activeLayer;
    state.grain = s.grain;
    state.grainType = s.grainType;
    state.grainSeed = s.grainSeed;
    state.blendMode = s.blendMode;
    state.goo = s.goo;
    state.colorSpace = s.colorSpace;
    state.editMode = s.editMode;
    state.selectedBlob = s.selectedBlob;
    state.currentPalette = s.currentPalette;
  }

  function colorsToBlobs(colors: [number, number, number][]) {
    return colors.map((c) => createDefaultBlob(c));
  }

  function render() {
    const allPalettes = [
      { name: "custom", idx: -1 },
      ...PALETTES.map((p, i) => ({ name: p.name, idx: i })),
    ];
    const showAi = hasApiKey();
    const blobs = activeBlobs();
    const sel = state.selectedBlob;
    const selBlob = sel >= 0 && sel < blobs.length ? blobs[sel] : null;

    container.innerHTML = `
      <div class="p-4 text-xs space-y-3 select-none max-h-screen overflow-y-auto">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1">
            <button id="btn-undo" class="w-6 h-6 rounded flex items-center justify-center bg-white/5 text-white/40 hover:bg-white/10 disabled:opacity-20 transition-colors" ${!canUndo(history) ? "disabled" : ""}>
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M6 2L3 5L6 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button id="btn-redo" class="w-6 h-6 rounded flex items-center justify-center bg-white/5 text-white/40 hover:bg-white/10 disabled:opacity-20 transition-colors" ${!canRedo(history) ? "disabled" : ""}>
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M4 2L7 5L4 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <span class="text-white/20 text-[9px] ml-1">${history.index + 1}/${history.entries.length}</span>
          </div>
          <div class="text-white/90 font-semibold text-sm tracking-wide">gx</div>
          <div class="flex items-center gap-2">
            <button id="btn-edit" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${state.editMode ? "bg-white/25 text-white" : "bg-white/5 text-white/40 hover:bg-white/10"}">[E]dit</button>
            <span class="text-white/20 text-[10px]" id="fps-display">--fps</span>
          </div>
        </div>

        <div class="flex gap-2">
          <button id="btn-randomize" class="flex-1 py-1.5 rounded bg-white/8 text-white/60 hover:bg-white/15 text-[10px] uppercase tracking-wider transition-colors">randomize</button>
          <button id="btn-shuffle" class="flex-1 py-1.5 rounded bg-white/5 text-white/50 hover:bg-white/10 text-[10px] uppercase tracking-wider transition-colors">shuffle</button>
        </div>

        ${showAi ? `
        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">ai palette</div>
          <div class="flex gap-1.5">
            <input type="text" id="ai-prompt" placeholder="prompt a palette..." class="flex-1 px-2 py-1.5 rounded bg-white/5 text-white/80 placeholder-white/20 text-[10px] border border-white/8 outline-none focus:border-white/20" />
            <button id="btn-ai" class="px-3 py-1.5 rounded bg-white/8 text-white/60 hover:bg-white/15 text-[10px] transition-colors shrink-0">go</button>
          </div>
          <div id="ai-status" class="text-white/20 text-[10px] hidden"></div>
        </div>` : ""}

        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">harmony</div>
          <input type="range" id="harmony-hue" min="0" max="360" step="1" value="0" class="w-full h-1" style="background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);border-radius:2px;" />
          <div class="flex flex-wrap gap-1">
            ${HARMONY_TYPES.map((n) => `<button data-harmony="${n}" class="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-white/50 hover:bg-white/10 transition-colors">${n}</button>`).join("")}
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">palette</div>
          <div class="flex flex-wrap gap-1">
            ${allPalettes.map((p) => `<button data-palette="${p.idx}" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${p.idx === state.currentPalette ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">${p.name}</button>`).join("")}
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <div class="text-white/40 uppercase tracking-wider text-[10px]">blend</div>
            <div class="flex gap-1">
              <button data-blend="0" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${state.blendMode === 0 ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">gaussian</button>
              <button data-blend="1" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${state.blendMode === 1 ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">metaball</button>
            </div>
          </div>
          ${state.blendMode === 1 ? `<div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-10">goo</span><input type="range" id="goo-slider" min="0.01" max="0.5" step="0.01" value="${state.goo}" class="flex-1 h-0.5" /></div>` : ""}
          <div class="flex items-center justify-between mt-1">
            <span class="text-white/30 text-[10px]">color space</span>
            <div class="flex gap-1">
              <button data-cspace="0" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${state.colorSpace === 0 ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">sRGB</button>
              <button data-cspace="1" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${state.colorSpace === 1 ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">OKLCH</button>
            </div>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">layers</div>
          <div class="space-y-1">
            ${state.layers.map((l, i) => `
              <div class="flex items-center gap-1.5 ${i === state.activeLayer ? "bg-white/10" : ""} rounded px-1.5 py-1 cursor-pointer">
                <button data-layer-vis="${i}" class="text-[10px] w-3 ${l.visible ? "text-white/60" : "text-white/20"}">${l.visible ? "o" : "-"}</button>
                <button data-layer-sel="${i}" class="flex-1 text-left text-[10px] ${i === state.activeLayer ? "text-white" : "text-white/50"}">${l.name}</button>
                <input type="range" data-layer-blur="${i}" min="0" max="64" step="1" value="${l.blurIterations}" class="w-14 h-0.5" title="blur" />
              </div>
            `).join("")}
          </div>
          <div class="flex gap-2">
            <button id="btn-add-layer" class="text-white/40 hover:text-white/70 text-[10px] transition-colors">+ layer</button>
            ${state.layers.length > 1 ? `<button id="btn-del-layer" class="text-white/40 hover:text-red-400/70 text-[10px] transition-colors">- remove</button>` : ""}
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <div class="text-white/40 uppercase tracking-wider text-[10px]">blobs</div>
            <button id="btn-add" class="text-white/40 hover:text-white/70 text-[10px] transition-colors">+ add</button>
          </div>
          <div class="space-y-1 max-h-36 overflow-y-auto pr-1">
            ${blobs.map((b, i) => `
              <div class="flex items-center gap-1.5 ${i === sel ? "bg-white/8 rounded px-1" : ""}" data-blob="${i}">
                <input type="color" value="${rgbToHex(b.r, b.g, b.b)}" data-color="${i}" class="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0" />
                <input type="range" data-radius="${i}" min="0.05" max="0.8" step="0.01" value="${b.radius}" class="flex-1 h-0.5" />
                <select data-shape="${i}" class="bg-white/5 text-white/60 text-[9px] rounded px-0.5 border-0 outline-none">
                  ${SHAPE_TYPES.map((s, si) => `<option value="${si}" ${b.shape === si ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </div>
            `).join("")}
          </div>
        </div>

        ${selBlob ? `
        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">selected</div>
          <div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-12">rotation</span><input type="range" id="sel-rotation" min="0" max="6.28" step="0.05" value="${selBlob.rotation}" class="flex-1 h-0.5" /></div>
          ${selBlob.shape === 1 || selBlob.shape === 3 ? `<div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-12">aspect</span><input type="range" id="sel-aspect" min="0.2" max="3" step="0.05" value="${selBlob.aspect}" class="flex-1 h-0.5" /></div>` : ""}
          ${selBlob.shape === 2 ? `<div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-12">inner r</span><input type="range" id="sel-inner" min="0.1" max="0.9" step="0.05" value="${selBlob.innerRadius}" class="flex-1 h-0.5" /></div>` : ""}
        </div>` : ""}

        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">noise</div>
          <div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-10">amt</span><input type="range" id="noise-amount" min="0" max="0.2" step="0.005" value="${blobs[0]?.noiseAmount ?? 0.04}" class="flex-1 h-0.5" /></div>
          <div class="flex items-center gap-2"><span class="text-white/30 text-[10px] w-10">scale</span><input type="range" id="noise-scale" min="0.5" max="10" step="0.1" value="${blobs[0]?.noiseScale ?? 3}" class="flex-1 h-0.5" /></div>
        </div>

        <div class="space-y-1.5">
          <div class="text-white/40 uppercase tracking-wider text-[10px]">grain</div>
          <input type="range" id="grain-slider" min="0" max="0.6" step="0.005" value="${state.grain}" class="w-full h-1" />
          <div class="flex flex-wrap gap-1">
            ${GRAIN_TYPES.map((n, i) => `<button data-grain-type="${i}" class="px-1.5 py-0.5 rounded text-[10px] transition-colors ${i === state.grainType ? "bg-white/20 text-white" : "bg-white/5 text-white/50 hover:bg-white/10"}">${n}</button>`).join("")}
          </div>
        </div>

        <div class="flex gap-2">
          <button id="btn-export" class="flex-1 py-2 rounded bg-white/8 text-white/70 hover:bg-white/15 text-[10px] uppercase tracking-wider transition-colors">export 4k</button>
          <button id="btn-wallpaper" class="flex-1 py-2 rounded bg-white/8 text-white/70 hover:bg-white/15 text-[10px] uppercase tracking-wider transition-colors">set wallpaper</button>
        </div>
      </div>
    `;
    bindEvents();
  }

  function bindEvents() {
    const q = <T extends HTMLElement>(s: string) => container.querySelector<T>(s);
    const qa = <T extends HTMLElement>(s: string) => container.querySelectorAll<T>(s);

    q<HTMLButtonElement>("#btn-undo")?.addEventListener("click", () => { const p = undoHistory(history); if (p) { applyState(p); render(); } });
    q<HTMLButtonElement>("#btn-redo")?.addEventListener("click", () => { const n = redoHistory(history); if (n) { applyState(n); render(); } });
    q<HTMLButtonElement>("#btn-edit")?.addEventListener("click", () => { state.editMode = !state.editMode; if (!state.editMode) state.selectedBlob = -1; render(); });
    qa<HTMLButtonElement>("[data-blend]").forEach((b) => b.addEventListener("click", () => { state.blendMode = parseInt(b.dataset.blend!); onCommit(); render(); }));
    q<HTMLInputElement>("#goo-slider")?.addEventListener("input", (e) => { state.goo = parseFloat((e.target as HTMLInputElement).value); });
    q<HTMLInputElement>("#goo-slider")?.addEventListener("change", () => onCommit());
    qa<HTMLButtonElement>("[data-cspace]").forEach((b) => b.addEventListener("click", () => { state.colorSpace = parseInt(b.dataset.cspace!); onCommit(); render(); }));

    q<HTMLButtonElement>("#btn-randomize")?.addEventListener("click", () => {
      activeLayer().blobs = generateRandomBlobs();
      state.currentPalette = -1;
      state.grain = 0;
      state.grainType = 1; // medium
      state.grainSeed = Math.random() * 1000;
      state.blendMode = Math.random() > 0.5 ? 1 : 0;
      state.goo = 0.05 + Math.random() * 0.3;
      activeLayer().blurIterations = 4 + Math.floor(Math.random() * 20);
      onCommit(); render();
    });
    q<HTMLButtonElement>("#btn-shuffle")?.addEventListener("click", () => {
      activeLayer().blobs = state.currentPalette >= 0 ? generateBlobs(PALETTES[state.currentPalette]) : generateRandomBlobs();
      state.grainSeed = Math.random() * 1000;
      onCommit(); render();
    });

    async function runAi() {
      const prompt = q<HTMLInputElement>("#ai-prompt")?.value.trim();
      if (!prompt) return;
      const st = q<HTMLElement>("#ai-status");
      if (st) { st.textContent = "generating..."; st.classList.remove("hidden"); }
      const colors = await generatePaletteFromText(prompt);
      if (colors) { activeLayer().blobs = colorsToBlobs(colors); state.currentPalette = -1; onCommit(); render(); }
      else if (st) { st.textContent = "failed"; st.classList.remove("hidden"); }
    }
    q<HTMLButtonElement>("#btn-ai")?.addEventListener("click", runAi);
    q<HTMLInputElement>("#ai-prompt")?.addEventListener("keydown", (e) => { if (e.key === "Enter") runAi(); });

    qa<HTMLButtonElement>("[data-harmony]").forEach((b) => b.addEventListener("click", () => {
      const hue = parseInt(q<HTMLInputElement>("#harmony-hue")?.value ?? "0");
      activeLayer().blobs = colorsToBlobs(generateHarmony(hue, b.dataset.harmony as HarmonyType, 3 + Math.floor(Math.random() * 5)));
      state.currentPalette = -1; onCommit(); render();
    }));

    qa<HTMLButtonElement>("[data-palette]").forEach((b) => b.addEventListener("click", () => {
      const idx = parseInt(b.dataset.palette!);
      state.currentPalette = idx;
      if (idx >= 0) activeLayer().blobs = generateBlobs(PALETTES[idx]);
      onCommit(); render();
    }));

    // Layers
    qa<HTMLButtonElement>("[data-layer-sel]").forEach((b) => b.addEventListener("click", () => { state.activeLayer = parseInt(b.dataset.layerSel!); state.selectedBlob = -1; render(); }));
    qa<HTMLButtonElement>("[data-layer-vis]").forEach((b) => b.addEventListener("click", () => { state.layers[parseInt(b.dataset.layerVis!)].visible = !state.layers[parseInt(b.dataset.layerVis!)].visible; render(); }));
    qa<HTMLInputElement>("[data-layer-blur]").forEach((el) => {
      el.addEventListener("input", () => { state.layers[parseInt(el.dataset.layerBlur!)].blurIterations = parseInt(el.value); });
      el.addEventListener("change", () => onCommit());
    });
    q<HTMLButtonElement>("#btn-add-layer")?.addEventListener("click", () => {
      state.layers.push({ name: `layer ${state.layers.length + 1}`, blobs: [createDefaultBlob()], blurIterations: 8, opacity: 1, visible: true });
      state.activeLayer = state.layers.length - 1;
      onCommit(); render();
    });
    q<HTMLButtonElement>("#btn-del-layer")?.addEventListener("click", () => {
      if (state.layers.length > 1) { state.layers.splice(state.activeLayer, 1); state.activeLayer = Math.min(state.activeLayer, state.layers.length - 1); state.selectedBlob = -1; onCommit(); render(); }
    });

    // Blobs
    qa<HTMLInputElement>("[data-color]").forEach((el) => {
      el.addEventListener("input", () => { const b = activeBlobs()[parseInt(el.dataset.color!)]; const [r, g, bb] = hexToRgb(el.value); b.r = r; b.g = g; b.b = bb; state.currentPalette = -1; });
      el.addEventListener("change", () => onCommit());
    });
    qa<HTMLInputElement>("[data-radius]").forEach((el) => {
      el.addEventListener("input", () => { activeBlobs()[parseInt(el.dataset.radius!)].radius = parseFloat(el.value); });
      el.addEventListener("change", () => onCommit());
    });
    qa<HTMLSelectElement>("[data-shape]").forEach((el) => el.addEventListener("change", () => { activeBlobs()[parseInt(el.dataset.shape!)].shape = parseInt(el.value); state.currentPalette = -1; onCommit(); render(); }));
    q<HTMLButtonElement>("#btn-add")?.addEventListener("click", () => { if (activeBlobs().length < 16) { activeBlobs().push(createDefaultBlob()); state.currentPalette = -1; onCommit(); render(); } });

    // Selected blob
    q<HTMLInputElement>("#sel-rotation")?.addEventListener("input", (e) => { if (state.selectedBlob >= 0) activeBlobs()[state.selectedBlob].rotation = parseFloat((e.target as HTMLInputElement).value); });
    q<HTMLInputElement>("#sel-rotation")?.addEventListener("change", () => onCommit());
    q<HTMLInputElement>("#sel-aspect")?.addEventListener("input", (e) => { if (state.selectedBlob >= 0) activeBlobs()[state.selectedBlob].aspect = parseFloat((e.target as HTMLInputElement).value); });
    q<HTMLInputElement>("#sel-aspect")?.addEventListener("change", () => onCommit());
    q<HTMLInputElement>("#sel-inner")?.addEventListener("input", (e) => { if (state.selectedBlob >= 0) activeBlobs()[state.selectedBlob].innerRadius = parseFloat((e.target as HTMLInputElement).value); });
    q<HTMLInputElement>("#sel-inner")?.addEventListener("change", () => onCommit());

    // Noise
    q<HTMLInputElement>("#noise-amount")?.addEventListener("input", (e) => { activeBlobs().forEach((b) => (b.noiseAmount = parseFloat((e.target as HTMLInputElement).value))); });
    q<HTMLInputElement>("#noise-amount")?.addEventListener("change", () => onCommit());
    q<HTMLInputElement>("#noise-scale")?.addEventListener("input", (e) => { activeBlobs().forEach((b) => (b.noiseScale = parseFloat((e.target as HTMLInputElement).value))); });
    q<HTMLInputElement>("#noise-scale")?.addEventListener("change", () => onCommit());

    // Grain
    q<HTMLInputElement>("#grain-slider")?.addEventListener("input", (e) => { state.grain = parseFloat((e.target as HTMLInputElement).value); });
    q<HTMLInputElement>("#grain-slider")?.addEventListener("change", () => onCommit());
    qa<HTMLButtonElement>("[data-grain-type]").forEach((b) => b.addEventListener("click", () => { state.grainType = parseInt(b.dataset.grainType!); state.grainSeed = Math.random() * 1000; onCommit(); render(); }));

    q<HTMLButtonElement>("#btn-export")?.addEventListener("click", () => onExport());
    q<HTMLButtonElement>("#btn-wallpaper")?.addEventListener("click", () => onWallpaper());
  }

  render();
  return {
    update(fps: number) {
      const el = container.querySelector("#fps-display");
      if (el) el.textContent = `${fps.toFixed(0)}fps`;
    },
  };
}
