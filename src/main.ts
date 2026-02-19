import "./style.css";
import { initGPU } from "./gpu/context";
import { Renderer } from "./gpu/renderer";
import { createPanel } from "./ui/panel";
import { createInitialState, createHistory, pushHistory } from "./state";
import { sampleColorsFromImage } from "./colorsampler";
import { setupEditMode } from "./editmode";

async function main() {
  const canvas = document.getElementById("gpu-canvas") as HTMLCanvasElement;
  const panelEl = document.getElementById("panel") as HTMLElement;

  // Create edit overlay canvas
  const overlay = document.createElement("canvas");
  overlay.id = "edit-overlay";
  overlay.className = "absolute inset-0 w-full h-full pointer-events-none";
  overlay.style.zIndex = "1";
  canvas.parentElement!.insertBefore(overlay, canvas.nextSibling);
  // In edit mode, overlay captures pointer events
  function updateOverlayPointerEvents() {
    overlay.style.pointerEvents = state.editMode ? "auto" : "none";
  }

  panelEl.innerHTML = `<div class="p-4 text-xs text-white/30">initializing gpu...</div>`;

  const state = createInitialState();
  const history = createHistory(state);

  try {
    const ctx = await initGPU(canvas);
    const renderer = new Renderer(ctx);

    let panelRef: ReturnType<typeof createPanel>;

    function rebuildPanel() {
      panelRef = createPanel(
        panelEl, state, history,
        () => { pushHistory(history, state); },
        () => { renderer.exportPNG(state, 3840, 2160); },
        () => { renderer.setWallpaper(state); }
      );
    }

    rebuildPanel();

    const editCtrl = setupEditMode(
      overlay, overlay, state,
      () => { pushHistory(history, state); },
      () => { updateOverlayPointerEvents(); rebuildPanel(); }
    );

    // Drag-and-drop image to sample colors
    document.addEventListener("dragover", (e) => e.preventDefault());
    document.addEventListener("drop", async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (!file || !file.type.startsWith("image/")) return;

      const colors = await sampleColorsFromImage(file, 10);
      const layer = state.layers[state.activeLayer];
      if (layer) {
        layer.blobs = colors.map((c) => ({
          x: 0.1 + Math.random() * 0.8,
          y: 0.1 + Math.random() * 0.8,
          radius: 0.15 + Math.random() * 0.4,
          noiseAmount: 0.02 + Math.random() * 0.06,
          r: c[0], g: c[1], b: c[2],
          noiseScale: 2.0 + Math.random() * 3.0,
          shape: 0, aspect: 1.0, rotation: 0, innerRadius: 0.5,
        }));
      }
      state.currentPalette = -1;
      pushHistory(history, state);
      rebuildPanel();
    });

    function loop() {
      renderer.frameSingle(state);
      panelRef.update(renderer.fps);
      requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    panelEl.innerHTML = `
      <div class="p-4 text-xs">
        <div class="font-bold mb-1 text-red-400">error</div>
        <div class="text-red-300">${(err as Error).message}</div>
      </div>
    `;
  }
}

main();
