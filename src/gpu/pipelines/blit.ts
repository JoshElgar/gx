import fullscreenVert from "../../shaders/fullscreen-quad.wgsl?raw";
import blitFrag from "../../shaders/blit.wgsl?raw";
import type { GPUContext } from "../context";

export interface BlitPipeline {
  pipeline: GPURenderPipeline;
  sampler: GPUSampler;
  paramsBuffer: GPUBuffer;
  paramsData: Float32Array;
  bindGroupLayout: GPUBindGroupLayout;
}

export function createBlitPipeline(ctx: GPUContext): BlitPipeline {
  const { device, format } = ctx;

  const vertModule = device.createShaderModule({ code: fullscreenVert });
  const fragModule = device.createShaderModule({ code: blitFrag });

  const sampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
  });

  const paramsData = new Float32Array(new ArrayBuffer(16));
  const paramsBuffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
    ],
  });

  const pipeline = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
    vertex: { module: vertModule, entryPoint: "vs_main" },
    fragment: {
      module: fragModule,
      entryPoint: "fs_main",
      targets: [{ format }],
    },
    primitive: { topology: "triangle-list" },
  });

  return { pipeline, sampler, paramsBuffer, paramsData, bindGroupLayout };
}

export function blitToScreen(
  pass: GPURenderPassEncoder,
  bp: BlitPipeline,
  device: GPUDevice,
  sourceView: GPUTextureView,
  grain: number,
  grainType: number,
  grainSeed: number
): void {
  bp.paramsData[0] = grain;
  bp.paramsData[1] = grainType;
  bp.paramsData[2] = grainSeed;
  bp.paramsData[3] = 0;
  device.queue.writeBuffer(bp.paramsBuffer, 0, bp.paramsData.buffer);

  const bindGroup = device.createBindGroup({
    layout: bp.bindGroupLayout,
    entries: [
      { binding: 0, resource: sourceView },
      { binding: 1, resource: bp.sampler },
      { binding: 2, resource: { buffer: bp.paramsBuffer } },
    ],
  });

  pass.setPipeline(bp.pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
}
