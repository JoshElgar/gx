struct BlitParams {
  grain: f32,
  grain_type: f32,   // 0=fine, 1=medium, 2=coarse, 3=stipple, 4=halftone
  seed: f32,         // static seed for deterministic grain
  _pad: f32,
};

@group(0) @binding(0) var input_tex: texture_2d<f32>;
@group(0) @binding(1) var tex_sampler: sampler;
@group(0) @binding(2) var<uniform> params: BlitParams;

struct VSOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

fn hash1(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn hash2(p: vec2f) -> vec2f {
  let k = vec2f(
    hash1(p),
    hash1(p + vec2f(47.1, 91.3))
  );
  return k;
}

// Fine: dense, small grain — classic film
fn grain_fine(uv: vec2f, seed: f32) -> f32 {
  let p = uv * 2000.0 + vec2f(seed * 137.0);
  return hash1(p) - 0.5;
}

// Medium: slightly clumpy, more texture
fn grain_medium(uv: vec2f, seed: f32) -> f32 {
  let p = uv * 800.0 + vec2f(seed * 137.0);
  let h1 = hash1(p);
  let h2 = hash1(floor(p * 0.5) + vec2f(seed * 41.0));
  return (h1 * 0.6 + h2 * 0.4) - 0.5;
}

// Coarse: large grain, gritty
fn grain_coarse(uv: vec2f, seed: f32) -> f32 {
  let p = floor(uv * 400.0) + vec2f(seed * 137.0);
  return hash1(p) - 0.5;
}

// Stipple: dotted, organic
fn grain_stipple(uv: vec2f, seed: f32) -> f32 {
  let p = uv * 600.0 + vec2f(seed * 137.0);
  let cell = floor(p);
  let f = fract(p) - 0.5;
  let r = hash2(cell);
  let d = length(f - (r - 0.5) * 0.8);
  return smoothstep(0.15, 0.0, d) - 0.3;
}

// Halftone: structured dots
fn grain_halftone(uv: vec2f, seed: f32) -> f32 {
  let scale = 300.0;
  let p = uv * scale + vec2f(seed * 17.0);
  let cell = floor(p);
  let f = fract(p) - 0.5;
  let d = length(f);
  let thresh = hash1(cell + vec2f(seed * 31.0)) * 0.4 + 0.1;
  return select(-0.3, 0.3, d < thresh);
}

@fragment
fn fs_main(in: VSOutput) -> @location(0) vec4f {
  var color = textureSample(input_tex, tex_sampler, in.uv);

  if (params.grain > 0.001) {
    var noise = 0.0;
    let t = u32(params.grain_type);
    switch t {
      case 0u: { noise = grain_fine(in.uv, params.seed); }
      case 1u: { noise = grain_medium(in.uv, params.seed); }
      case 2u: { noise = grain_coarse(in.uv, params.seed); }
      case 3u: { noise = grain_stipple(in.uv, params.seed); }
      case 4u: { noise = grain_halftone(in.uv, params.seed); }
      default: { noise = grain_fine(in.uv, params.seed); }
    }
    color = vec4f(color.rgb + vec3f(noise * params.grain), color.a);
  }

  return color;
}
