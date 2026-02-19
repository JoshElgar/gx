import fullscreenVert from "../../shaders/fullscreen-quad.wgsl?raw";
import noiseWGSL from "../../shaders/noise.wgsl?raw";
import blobsWGSL from "../../shaders/blobs.wgsl?raw";
import type { GPUContext } from "../context";

// Must match WGSL Blob struct: 48 bytes (12 floats)
// pos(2) + radius(1) + noise_amount(1) + color(3,padded to 4) + noise_scale(1) + shape(1) + aspect(1) + rotation(1) + inner_radius(1)
const BLOB_STRIDE = 12;
const MAX_BLOBS = 16;

export type ShapeType = "circle" | "rectangle" | "ring" | "ellipse";
export const SHAPE_TYPES: ShapeType[] = ["circle", "rectangle", "ring", "ellipse"];

export interface BlobData {
  x: number;
  y: number;
  radius: number;
  noiseAmount: number;
  r: number;
  g: number;
  b: number;
  noiseScale: number;
  shape: number;       // 0=circle, 1=rect, 2=ring, 3=ellipse
  aspect: number;      // width/height ratio
  rotation: number;    // radians
  innerRadius: number; // ring inner radius (0-1)
}

export interface BlobPipeline {
  pipeline: GPURenderPipeline;
  paramsBuffer: GPUBuffer;
  blobBuffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  paramsData: Float32Array;
  blobData: Float32Array;
}

export function createBlobPipeline(
  ctx: GPUContext,
  targetFormat: GPUTextureFormat
): BlobPipeline {
  const { device } = ctx;

  const vertModule = device.createShaderModule({ code: fullscreenVert });
  const fragModule = device.createShaderModule({
    code: noiseWGSL + "\n" + blobsWGSL,
  });

  const paramsData = new Float32Array(new ArrayBuffer(32));
  const paramsBuffer = device.createBuffer({
    size: 32,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const blobData = new Float32Array(new ArrayBuffer(MAX_BLOBS * BLOB_STRIDE * 4));
  const blobBuffer = device.createBuffer({
    size: blobData.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });

  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
    ],
  });

  const bindGroup = device.createBindGroup({
    layout: bindGroupLayout,
    entries: [
      { binding: 0, resource: { buffer: paramsBuffer } },
      { binding: 1, resource: { buffer: blobBuffer } },
    ],
  });

  const pipeline = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
    vertex: { module: vertModule, entryPoint: "vs_main" },
    fragment: {
      module: fragModule,
      entryPoint: "fs_main",
      targets: [{ format: targetFormat }],
    },
    primitive: { topology: "triangle-list" },
  });

  return { pipeline, paramsBuffer, blobBuffer, bindGroup, paramsData, blobData };
}

export function updateBlobUniforms(
  queue: GPUQueue,
  bp: BlobPipeline,
  width: number,
  height: number,
  blobs: BlobData[],
  time: number,
  blendMode: number = 0,
  goo: number = 0.15,
  colorSpace: number = 1
): void {
  bp.paramsData[0] = width;
  bp.paramsData[1] = height;
  bp.paramsData[2] = blobs.length;
  bp.paramsData[3] = time;
  bp.paramsData[4] = blendMode;
  bp.paramsData[5] = goo;
  bp.paramsData[6] = colorSpace;
  bp.paramsData[7] = 0;
  queue.writeBuffer(bp.paramsBuffer, 0, bp.paramsData.buffer);

  for (let i = 0; i < blobs.length && i < MAX_BLOBS; i++) {
    const b = blobs[i];
    const o = i * BLOB_STRIDE;
    bp.blobData[o + 0] = b.x;
    bp.blobData[o + 1] = b.y;
    bp.blobData[o + 2] = b.radius;
    bp.blobData[o + 3] = b.noiseAmount;
    bp.blobData[o + 4] = b.r;
    bp.blobData[o + 5] = b.g;
    bp.blobData[o + 6] = b.b;
    bp.blobData[o + 7] = b.noiseScale;
    bp.blobData[o + 8] = b.shape;
    bp.blobData[o + 9] = b.aspect;
    bp.blobData[o + 10] = b.rotation;
    bp.blobData[o + 11] = b.innerRadius;
  }
  queue.writeBuffer(bp.blobBuffer, 0, bp.blobData.buffer);
}

export function renderBlobs(pass: GPURenderPassEncoder, bp: BlobPipeline): void {
  pass.setPipeline(bp.pipeline);
  pass.setBindGroup(0, bp.bindGroup);
  pass.draw(3);
}
