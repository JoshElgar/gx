import fullscreenVert from "../../shaders/fullscreen-quad.wgsl?raw";
import blurFrag from "../../shaders/blur.wgsl?raw";
import type { GPUContext } from "../context";

export interface BlurPipeline {
  pipeline: GPURenderPipeline;
  sampler: GPUSampler;
  paramsBuffer: GPUBuffer;
  paramsData: Float32Array;
  textures: [GPUTexture, GPUTexture];
  views: [GPUTextureView, GPUTextureView];
  bindGroups: [GPUBindGroup, GPUBindGroup];
  bindGroupLayout: GPUBindGroupLayout;
  width: number;
  height: number;
}

const TEXTURE_FORMAT: GPUTextureFormat = "rgba16float";

export function createBlurPipeline(
  ctx: GPUContext,
  width: number,
  height: number
): BlurPipeline {
  const { device } = ctx;

  const vertModule = device.createShaderModule({ code: fullscreenVert });
  const fragModule = device.createShaderModule({ code: blurFrag });

  const sampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });

  // 16 bytes: vec2f resolution, f32 iteration, f32 pad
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

  const textures = createPingPongTextures(device, width, height);
  const views: [GPUTextureView, GPUTextureView] = [
    textures[0].createView(),
    textures[1].createView(),
  ];

  const bindGroups = createBindGroups(device, bindGroupLayout, views, sampler, paramsBuffer);

  const pipeline = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
    vertex: { module: vertModule, entryPoint: "vs_main" },
    fragment: {
      module: fragModule,
      entryPoint: "fs_main",
      targets: [{ format: TEXTURE_FORMAT }],
    },
    primitive: { topology: "triangle-list" },
  });

  return {
    pipeline,
    sampler,
    paramsBuffer,
    paramsData,
    textures,
    views,
    bindGroups,
    bindGroupLayout,
    width,
    height,
  };
}

function createPingPongTextures(
  device: GPUDevice,
  width: number,
  height: number
): [GPUTexture, GPUTexture] {
  const desc: GPUTextureDescriptor = {
    size: { width, height },
    format: TEXTURE_FORMAT,
    usage:
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.TEXTURE_BINDING,
  };
  return [device.createTexture(desc), device.createTexture(desc)];
}

function createBindGroups(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  views: [GPUTextureView, GPUTextureView],
  sampler: GPUSampler,
  paramsBuffer: GPUBuffer
): [GPUBindGroup, GPUBindGroup] {
  // bindGroup[0] reads texture[0], bindGroup[1] reads texture[1]
  return [
    device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: views[0] },
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: paramsBuffer } },
      ],
    }),
    device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: views[1] },
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: paramsBuffer } },
      ],
    }),
  ];
}

export function resizeBlur(ctx: GPUContext, bp: BlurPipeline, width: number, height: number): void {
  bp.textures[0].destroy();
  bp.textures[1].destroy();
  bp.textures = createPingPongTextures(ctx.device, width, height);
  bp.views = [bp.textures[0].createView(), bp.textures[1].createView()];
  bp.bindGroups = createBindGroups(
    ctx.device,
    bp.bindGroupLayout,
    bp.views,
    bp.sampler,
    bp.paramsBuffer
  );
  bp.width = width;
  bp.height = height;
}

/**
 * Run Kawase blur iterations. Reads from sourceView, writes ping-pong between textures.
 * Returns the view containing the final result.
 */
export function runBlur(
  encoder: GPUCommandEncoder,
  queue: GPUQueue,
  bp: BlurPipeline,
  sourceView: GPUTextureView,
  iterations: number
): GPUTextureView {
  // For the first iteration, we need a special bind group reading from the source
  // We'll render source → texture[1], then ping-pong from there

  // Create a temporary bind group for the source texture
  const sourceBindGroup = bp.pipeline.getBindGroupLayout(0)
    ? undefined
    : undefined;

  // Actually, we'll copy the approach: first iteration reads source, writes to tex[1]
  // Subsequent iterations ping-pong between tex[0] and tex[1]

  let readIdx = 0;
  let writeIdx = 1;

  for (let i = 0; i < iterations; i++) {
    bp.paramsData[0] = bp.width;
    bp.paramsData[1] = bp.height;
    bp.paramsData[2] = i; // iteration
    bp.paramsData[3] = 0;
    queue.writeBuffer(bp.paramsBuffer, 0, bp.paramsData.buffer);

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: bp.views[writeIdx],
          loadOp: "clear" as GPULoadOp,
          storeOp: "store" as GPUStoreOp,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });

    pass.setPipeline(bp.pipeline);

    if (i === 0) {
      // First pass: read from source (which is in texture[0])
      pass.setBindGroup(0, bp.bindGroups[0]); // reads texture[0]
    } else {
      pass.setBindGroup(0, bp.bindGroups[readIdx]); // reads ping-pong
    }

    pass.draw(3);
    pass.end();

    // Swap
    const tmp = readIdx;
    readIdx = writeIdx;
    writeIdx = tmp;
  }

  // The result is in the last texture we wrote to, which is now at readIdx
  return bp.views[readIdx];
}

export function getFirstTextureView(bp: BlurPipeline): GPUTextureView {
  return bp.views[0];
}

export { TEXTURE_FORMAT };
