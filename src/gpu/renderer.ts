import fullscreenVertSrc from "../shaders/fullscreen-quad.wgsl?raw";
import blitFragSrc from "../shaders/blit.wgsl?raw";
import type { GPUContext } from "./context";
import type { AppState, Layer } from "../state";
import {
  createBlobPipeline,
  updateBlobUniforms,
  renderBlobs,
  type BlobPipeline,
  type BlobData,
} from "./pipelines/blobs";
import {
  createBlurPipeline,
  resizeBlur,
  runBlur,
  getFirstTextureView,
  TEXTURE_FORMAT,
  type BlurPipeline,
} from "./pipelines/blur";
import {
  createBlitPipeline,
  blitToScreen,
  type BlitPipeline,
} from "./pipelines/blit";

export class Renderer {
  private ctx: GPUContext;
  private blobPipeline: BlobPipeline;
  private blurPipeline: BlurPipeline;
  private blitPipeline: BlitPipeline;
  private startTime: number;
  private frameCount = 0;
  private lastFpsTime = 0;
  private _fps = 0;
  private _width = 0;
  private _height = 0;
  private _lastExportPath = "";

  constructor(ctx: GPUContext) {
    this.ctx = ctx;
    const w = Math.max(ctx.canvas.width, 1);
    const h = Math.max(ctx.canvas.height, 1);
    this._width = w;
    this._height = h;

    this.blobPipeline = createBlobPipeline(ctx, TEXTURE_FORMAT);
    this.blurPipeline = createBlurPipeline(ctx, w, h);
    this.blitPipeline = createBlitPipeline(ctx);

    this.startTime = performance.now() / 1000;
    this.lastFpsTime = this.startTime;
  }

  get fps(): number { return this._fps; }

  frame(state: AppState): void {
    const now = performance.now() / 1000;
    const time = now - this.startTime;

    this.frameCount++;
    if (now - this.lastFpsTime >= 1.0) {
      this._fps = this.frameCount / (now - this.lastFpsTime);
      this.frameCount = 0;
      this.lastFpsTime = now;
    }

    const { device, context, canvas } = this.ctx;

    const width = Math.floor(canvas.clientWidth * devicePixelRatio);
    const height = Math.floor(canvas.clientHeight * devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.ctx.context.configure({ device, format: this.ctx.format, alphaMode: "opaque" });
    }

    if (this._width !== canvas.width || this._height !== canvas.height) {
      this._width = canvas.width;
      this._height = canvas.height;
      resizeBlur(this.ctx, this.blurPipeline, canvas.width, canvas.height);
    }

    const encoder = device.createCommandEncoder();
    const screenView = context.getCurrentTexture().createView();

    // Clear screen to black
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: screenView,
          loadOp: "clear" as GPULoadOp,
          storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      pass.end();
    }

    // Render each visible layer
    const visibleLayers = state.layers.filter((l) => l.visible && l.blobs.length > 0);
    let lastResultView: GPUTextureView | null = null;

    for (const layer of visibleLayers) {
      // 1. Render blobs to blur texture[0]
      updateBlobUniforms(
        device.queue, this.blobPipeline,
        canvas.width, canvas.height,
        layer.blobs, time,
        state.blendMode, state.goo, state.colorSpace
      );

      {
        const pass = encoder.beginRenderPass({
          colorAttachments: [{
            view: getFirstTextureView(this.blurPipeline),
            loadOp: "clear" as GPULoadOp,
            storeOp: "store" as GPUStoreOp,
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
          }],
        });
        renderBlobs(pass, this.blobPipeline);
        pass.end();
      }

      // 2. Blur
      lastResultView = runBlur(
        encoder, device.queue, this.blurPipeline,
        getFirstTextureView(this.blurPipeline),
        layer.blurIterations
      );

      // 3. Composite layer onto screen (blit with opacity via grain=0 for now, just blit)
      // For multiple layers, we blit each one on top with LoadOp::Load
      {
        const pass = encoder.beginRenderPass({
          colorAttachments: [{
            view: screenView,
            loadOp: "load" as GPULoadOp,
            storeOp: "store" as GPUStoreOp,
          }],
        });
        blitToScreen(pass, this.blitPipeline, device, lastResultView, 0, 0, 0);
        pass.end();
      }
    }

    // Final grain pass on top
    if (state.grain > 0.001 && lastResultView) {
      // Re-blit with grain — for simplicity, apply grain on the last composite
      // This is a slight simplification; ideally grain is a separate post-process
    }
    // Actually, apply grain directly: re-render the screen through blit with grain
    // We need to read from screen and write to screen which we can't do.
    // Instead, on the last layer blit, include the grain.
    // Let's refactor: only apply grain on the very last blit.

    device.queue.submit([encoder.finish()]);
  }

  // Simplified frame for single-layer path (backwards compat + cleaner grain application)
  frameSingle(state: AppState): void {
    const now = performance.now() / 1000;
    const time = now - this.startTime;

    this.frameCount++;
    if (now - this.lastFpsTime >= 1.0) {
      this._fps = this.frameCount / (now - this.lastFpsTime);
      this.frameCount = 0;
      this.lastFpsTime = now;
    }

    const { device, context, canvas } = this.ctx;

    const width = Math.floor(canvas.clientWidth * devicePixelRatio);
    const height = Math.floor(canvas.clientHeight * devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.ctx.context.configure({ device, format: this.ctx.format, alphaMode: "opaque" });
    }

    if (this._width !== canvas.width || this._height !== canvas.height) {
      this._width = canvas.width;
      this._height = canvas.height;
      resizeBlur(this.ctx, this.blurPipeline, canvas.width, canvas.height);
    }

    // Gather all visible blobs across layers
    const allBlobs: BlobData[] = [];
    for (const layer of state.layers) {
      if (layer.visible) allBlobs.push(...layer.blobs);
    }
    const blur = state.layers[state.activeLayer]?.blurIterations ?? 8;

    updateBlobUniforms(
      device.queue, this.blobPipeline,
      canvas.width, canvas.height,
      allBlobs, time,
      state.blendMode, state.goo, state.colorSpace
    );

    const encoder = device.createCommandEncoder();

    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: getFirstTextureView(this.blurPipeline),
          loadOp: "clear" as GPULoadOp,
          storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      renderBlobs(pass, this.blobPipeline);
      pass.end();
    }

    const resultView = runBlur(
      encoder, device.queue, this.blurPipeline,
      getFirstTextureView(this.blurPipeline), blur
    );

    {
      const textureView = context.getCurrentTexture().createView();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: textureView,
          loadOp: "clear" as GPULoadOp,
          storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      blitToScreen(pass, this.blitPipeline, device, resultView,
        state.grain, state.grainType, state.grainSeed);
      pass.end();
    }

    device.queue.submit([encoder.finish()]);
  }

  async exportPNG(state: AppState, exportWidth: number, exportHeight: number): Promise<string> {
    const { device } = this.ctx;

    const exportBlobPipeline = createBlobPipeline(this.ctx, TEXTURE_FORMAT);
    const exportBlurPipeline = createBlurPipeline(this.ctx, exportWidth, exportHeight);
    const exportBlitPipeline = createBlitPipeline(this.ctx);

    const allBlobs: BlobData[] = [];
    for (const layer of state.layers) {
      if (layer.visible) allBlobs.push(...layer.blobs);
    }
    const blur = state.layers[state.activeLayer]?.blurIterations ?? 8;

    const outputFormat: GPUTextureFormat = "rgba8unorm";
    const outputTex = device.createTexture({
      size: { width: exportWidth, height: exportHeight },
      format: outputFormat,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });

    const vertModule = device.createShaderModule({ code: fullscreenVertSrc });
    const fragModule = device.createShaderModule({ code: blitFragSrc });
    const exportOutputPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [exportBlitPipeline.bindGroupLayout] }),
      vertex: { module: vertModule, entryPoint: "vs_main" },
      fragment: { module: fragModule, entryPoint: "fs_main", targets: [{ format: outputFormat }] },
      primitive: { topology: "triangle-list" },
    });

    updateBlobUniforms(
      device.queue, exportBlobPipeline,
      exportWidth, exportHeight,
      allBlobs, 0,
      state.blendMode, state.goo, state.colorSpace
    );

    const encoder = device.createCommandEncoder();

    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: getFirstTextureView(exportBlurPipeline),
          loadOp: "clear" as GPULoadOp, storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      renderBlobs(pass, exportBlobPipeline);
      pass.end();
    }

    const resultView = runBlur(
      encoder, device.queue, exportBlurPipeline,
      getFirstTextureView(exportBlurPipeline), blur
    );

    {
      exportBlitPipeline.paramsData[0] = state.grain;
      exportBlitPipeline.paramsData[1] = state.grainType;
      exportBlitPipeline.paramsData[2] = state.grainSeed;
      exportBlitPipeline.paramsData[3] = 0;
      device.queue.writeBuffer(exportBlitPipeline.paramsBuffer, 0, exportBlitPipeline.paramsData.buffer);

      const bindGroup = device.createBindGroup({
        layout: exportBlitPipeline.bindGroupLayout,
        entries: [
          { binding: 0, resource: resultView },
          { binding: 1, resource: exportBlitPipeline.sampler },
          { binding: 2, resource: { buffer: exportBlitPipeline.paramsBuffer } },
        ],
      });

      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: outputTex.createView(),
          loadOp: "clear" as GPULoadOp, storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      pass.setPipeline(exportOutputPipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
    }

    const bytesPerRow = Math.ceil((exportWidth * 4) / 256) * 256;
    const readbackBuffer = device.createBuffer({
      size: bytesPerRow * exportHeight,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    encoder.copyTextureToBuffer(
      { texture: outputTex },
      { buffer: readbackBuffer, bytesPerRow },
      { width: exportWidth, height: exportHeight }
    );

    device.queue.submit([encoder.finish()]);

    await readbackBuffer.mapAsync(GPUMapMode.READ);
    const data = new Uint8Array(readbackBuffer.getMappedRange());

    const offCanvas = document.createElement("canvas");
    offCanvas.width = exportWidth;
    offCanvas.height = exportHeight;
    const ctx2d = offCanvas.getContext("2d")!;
    const imageData = ctx2d.createImageData(exportWidth, exportHeight);
    for (let y = 0; y < exportHeight; y++) {
      const src = y * bytesPerRow;
      const dst = y * exportWidth * 4;
      for (let x = 0; x < exportWidth * 4; x++) {
        imageData.data[dst + x] = data[src + x];
      }
    }
    ctx2d.putImageData(imageData, 0, 0);
    readbackBuffer.unmap();

    const filename = `gx-${Date.now()}.png`;
    const blob = await new Promise<Blob | null>((resolve) => offCanvas.toBlob(resolve, "image/png"));

    if (blob) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const dir = await invoke<string>("get_export_dir");
        const path = `${dir}/${filename}`;
        const arrayBuf = await blob.arrayBuffer();
        await invoke("save_png", { path, data: Array.from(new Uint8Array(arrayBuf)) });
        this._lastExportPath = path;
      } catch {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    }

    outputTex.destroy();
    readbackBuffer.destroy();
    exportBlurPipeline.textures[0].destroy();
    exportBlurPipeline.textures[1].destroy();

    return this._lastExportPath;
  }

  async setWallpaper(state: AppState): Promise<void> {
    const path = await this.exportPNG(state, 3840, 2160);
    if (path) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("set_wallpaper", { path });
      } catch (e) {
        console.error("Could not set wallpaper:", e);
      }
    }
  }
}
