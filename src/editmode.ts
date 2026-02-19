import type { AppState } from "./state";
import type { BlobData } from "./gpu/pipelines/blobs";

export interface EditController {
  destroy: () => void;
}

// Small fixed grab radius in normalized coords (relative to screen height)
const GRAB_RADIUS = 0.025;

export function setupEditMode(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  state: AppState,
  onCommit: () => void,
  onRender: () => void
): EditController {
  let dragging = -1;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  function getBlobs(): BlobData[] {
    return state.layers[state.activeLayer]?.blobs ?? [];
  }

  function canvasToNorm(e: MouseEvent): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [
      (e.clientX - rect.left) / rect.width,
      (e.clientY - rect.top) / rect.height,
    ];
  }

  function centerDist(nx: number, ny: number, b: BlobData): number {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const dx = (nx - b.x) * aspect;
    const dy = ny - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function hitTest(nx: number, ny: number): number {
    const blobs = getBlobs();
    let bestIdx = -1;
    let bestDist = Infinity;

    // Find the closest blob center within GRAB_RADIUS, but only if
    // no other blob's center is closer (prevents overlapping grabs)
    for (let i = blobs.length - 1; i >= 0; i--) {
      const dist = centerDist(nx, ny, blobs[i]);
      if (dist < GRAB_RADIUS && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function onMouseDown(e: MouseEvent) {
    if (!state.editMode) return;
    const [nx, ny] = canvasToNorm(e);
    const hit = hitTest(nx, ny);
    if (hit >= 0) {
      dragging = hit;
      state.selectedBlob = hit;
      const blobs = getBlobs();
      dragOffsetX = blobs[hit].x - nx;
      dragOffsetY = blobs[hit].y - ny;
      onRender();
    } else {
      state.selectedBlob = -1;
      dragging = -1;
      onRender();
    }
    drawOverlay();
  }

  function onMouseMove(e: MouseEvent) {
    if (!state.editMode) return;

    const [nx, ny] = canvasToNorm(e);

    if (dragging >= 0) {
      const blobs = getBlobs();
      if (blobs[dragging]) {
        blobs[dragging].x = Math.max(0, Math.min(1, nx + dragOffsetX));
        blobs[dragging].y = Math.max(0, Math.min(1, ny + dragOffsetY));
      }
    }

    drawOverlay(nx, ny);
  }

  function onMouseUp() {
    if (dragging >= 0) {
      dragging = -1;
      onCommit();
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "e" || e.key === "E") {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      state.editMode = !state.editMode;
      state.selectedBlob = -1;
      dragging = -1;
      drawOverlay();
      onRender();
    }
    if (e.key === "Escape" && state.editMode) {
      state.editMode = false;
      state.selectedBlob = -1;
      dragging = -1;
      drawOverlay();
      onRender();
    }
  }

  function drawOverlay(mouseNx?: number, mouseNy?: number) {
    const ctx = overlay.getContext("2d")!;
    const w = overlay.width = canvas.clientWidth * devicePixelRatio;
    const h = overlay.height = canvas.clientHeight * devicePixelRatio;
    overlay.style.width = canvas.clientWidth + "px";
    overlay.style.height = canvas.clientHeight + "px";
    ctx.clearRect(0, 0, w, h);

    if (!state.editMode) return;

    const blobs = getBlobs();
    const grabR = GRAB_RADIUS * h; // grab radius in pixels

    // Determine which blob the mouse is hovering over
    let hoveredIdx = -1;
    if (mouseNx !== undefined && mouseNy !== undefined && dragging < 0) {
      hoveredIdx = hitTest(mouseNx, mouseNy);
    }

    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const cx = b.x * w;
      const cy = b.y * h;
      const rx = b.radius * h;
      const selected = i === state.selectedBlob;
      const hovered = i === hoveredIdx;

      ctx.save();
      ctx.translate(cx, cy);
      if (b.rotation) ctx.rotate(b.rotation);

      // Shape outline
      ctx.strokeStyle = selected ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)";
      ctx.lineWidth = selected ? 1.5 : 0.5;
      ctx.setLineDash(selected ? [] : [4, 4]);

      const shape = b.shape ?? 0;
      if (shape === 0 || shape === 3) {
        const rxDraw = shape === 3 ? rx * (b.aspect ?? 1) : rx;
        ctx.beginPath();
        ctx.ellipse(0, 0, rxDraw, rx, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shape === 1) {
        const hw = rx * (b.aspect ?? 1);
        ctx.strokeRect(-hw, -rx, hw * 2, rx * 2);
      } else if (shape === 2) {
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, rx, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * (b.innerRadius ?? 0.5), rx * (b.innerRadius ?? 0.5), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Grab handle at center (not rotated — always a circle)
      const handleActive = selected || hovered || dragging === i;
      ctx.beginPath();
      ctx.arc(cx, cy, grabR, 0, Math.PI * 2);
      ctx.fillStyle = handleActive ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.04)";
      ctx.fill();
      ctx.strokeStyle = handleActive ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.2)";
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.stroke();

      // Center dot
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = handleActive ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.35)";
      ctx.fill();
    }

    // Edit indicator
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = `${11 * devicePixelRatio}px monospace`;
    ctx.fillText("EDIT (E)", 10 * devicePixelRatio, 20 * devicePixelRatio);
  }

  canvas.addEventListener("mousedown", onMouseDown);
  canvas.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("keydown", onKeyDown);

  drawOverlay();

  return {
    destroy() {
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
    },
  };
}
