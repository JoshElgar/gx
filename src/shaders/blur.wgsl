// Kawase blur — simple iterative blur with excellent quality
// Each pass samples 5 points with increasing offset

struct BlurParams {
  resolution: vec2f,
  iteration: f32,
  _pad: f32,
};

@group(0) @binding(0) var input_tex: texture_2d<f32>;
@group(0) @binding(1) var tex_sampler: sampler;
@group(0) @binding(2) var<uniform> params: BlurParams;

struct VSOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@fragment
fn fs_main(in: VSOutput) -> @location(0) vec4f {
  let texel = 1.0 / params.resolution;
  let offset = texel * (params.iteration + 0.5);

  var color = textureSample(input_tex, tex_sampler, in.uv);
  color += textureSample(input_tex, tex_sampler, in.uv + vec2f( offset.x,  offset.y));
  color += textureSample(input_tex, tex_sampler, in.uv + vec2f(-offset.x,  offset.y));
  color += textureSample(input_tex, tex_sampler, in.uv + vec2f( offset.x, -offset.y));
  color += textureSample(input_tex, tex_sampler, in.uv + vec2f(-offset.x, -offset.y));

  return color / 5.0;
}
