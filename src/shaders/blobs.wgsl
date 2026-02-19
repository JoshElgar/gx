// shape: 0=circle, 1=rectangle, 2=ring, 3=ellipse
struct Blob {
  pos: vec2f,
  radius: f32,
  noise_amount: f32,
  color: vec3f,        // sRGB
  noise_scale: f32,
  shape: f32,
  aspect: f32,
  rotation: f32,
  inner_radius: f32,
};

struct Params {
  resolution: vec2f,
  blob_count: f32,
  time: f32,
  blend_mode: f32,     // 0=gaussian, 1=metaball
  goo: f32,
  color_space: f32,    // 0=sRGB, 1=OKLab
  _pad: f32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> blobs: array<Blob>;

struct VSOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

// --- OKLab color space conversions ---
// sRGB → Linear sRGB
fn srgb_to_linear(c: vec3f) -> vec3f {
  return vec3f(
    select(c.x / 12.92, pow((c.x + 0.055) / 1.055, 2.4), c.x > 0.04045),
    select(c.y / 12.92, pow((c.y + 0.055) / 1.055, 2.4), c.y > 0.04045),
    select(c.z / 12.92, pow((c.z + 0.055) / 1.055, 2.4), c.z > 0.04045),
  );
}

// Linear sRGB → sRGB
fn linear_to_srgb(c: vec3f) -> vec3f {
  let cl = clamp(c, vec3f(0.0), vec3f(1.0));
  return vec3f(
    select(cl.x * 12.92, 1.055 * pow(cl.x, 1.0 / 2.4) - 0.055, cl.x > 0.0031308),
    select(cl.y * 12.92, 1.055 * pow(cl.y, 1.0 / 2.4) - 0.055, cl.y > 0.0031308),
    select(cl.z * 12.92, 1.055 * pow(cl.z, 1.0 / 2.4) - 0.055, cl.z > 0.0031308),
  );
}

// Linear sRGB → OKLab
fn linear_srgb_to_oklab(c: vec3f) -> vec3f {
  let l = 0.4122214708 * c.x + 0.5363325363 * c.y + 0.0514459929 * c.z;
  let m = 0.2119034982 * c.x + 0.6806995451 * c.y + 0.1073969566 * c.z;
  let s = 0.0883024619 * c.x + 0.2817188376 * c.y + 0.6299787005 * c.z;

  let l_ = pow(max(l, 0.0), 1.0 / 3.0);
  let m_ = pow(max(m, 0.0), 1.0 / 3.0);
  let s_ = pow(max(s, 0.0), 1.0 / 3.0);

  return vec3f(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  );
}

// OKLab → Linear sRGB
fn oklab_to_linear_srgb(lab: vec3f) -> vec3f {
  let l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  let m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  let s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;

  let l = l_ * l_ * l_;
  let m = m_ * m_ * m_;
  let s = s_ * s_ * s_;

  return vec3f(
     4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  );
}

fn srgb_to_oklab(c: vec3f) -> vec3f {
  return linear_srgb_to_oklab(srgb_to_linear(c));
}

fn oklab_to_srgb(lab: vec3f) -> vec3f {
  return linear_to_srgb(oklab_to_linear_srgb(lab));
}

// --- SDF / shape functions ---
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

fn rotate2d(p: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(p.x * c - p.y * s, p.x * s + p.y * c);
}

fn sdf_circle(p: vec2f, r: f32) -> f32 { return length(p) - r; }

fn sdf_box(p: vec2f, half_size: vec2f) -> f32 {
  let d = abs(p) - half_size;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}

fn sdf_ring(p: vec2f, outer: f32, inner_frac: f32) -> f32 {
  let d = length(p);
  let inner = outer * inner_frac;
  return abs(d - (outer + inner) * 0.5) - (outer - inner) * 0.5;
}

fn sdf_ellipse(p: vec2f, r: f32, aspect_ratio: f32) -> f32 {
  return length(vec2f(p.x / max(aspect_ratio, 0.01), p.y)) - r;
}

fn get_blob_sdf(p_aspect: vec2f, uv: vec2f, blob: Blob, i: u32, aspect: f32) -> f32 {
  let blob_pos = vec2f(blob.pos.x * aspect, blob.pos.y);
  var local_p = p_aspect - blob_pos;

  if (abs(blob.rotation) > 0.001) {
    local_p = rotate2d(local_p, blob.rotation);
  }

  var noise_offset = 0.0;
  if (blob.noise_amount > 0.001) {
    let noise_pos = uv * blob.noise_scale + vec2f(f32(i) * 7.3);
    noise_offset = snoise2(noise_pos) * blob.noise_amount;
  }

  var dist: f32;
  let shape = u32(blob.shape);
  switch shape {
    case 0u: { dist = sdf_circle(local_p, blob.radius); }
    case 1u: { dist = sdf_box(local_p, vec2f(blob.radius * max(blob.aspect, 0.1), blob.radius)); }
    case 2u: { dist = sdf_ring(local_p, blob.radius, blob.inner_radius); }
    case 3u: { dist = sdf_ellipse(local_p, blob.radius, blob.aspect); }
    default: { dist = sdf_circle(local_p, blob.radius); }
  }

  return dist + noise_offset;
}

fn get_gauss_weight(p_aspect: vec2f, uv: vec2f, blob: Blob, i: u32, aspect: f32) -> f32 {
  let dist = get_blob_sdf(p_aspect, uv, blob, i, aspect);
  let sigma = blob.radius * 0.5;
  return exp(-(max(dist, 0.0) * max(dist, 0.0)) / (2.0 * sigma * sigma));
}

// Convert blob color to blend space
fn to_blend_space(c: vec3f, oklab: bool) -> vec3f {
  if (oklab) { return srgb_to_oklab(c); }
  return c;
}

fn from_blend_space(c: vec3f, oklab: bool) -> vec3f {
  if (oklab) { return oklab_to_srgb(c); }
  return c;
}

fn blend_gaussian(uv_aspect: vec2f, uv: vec2f, aspect: f32, count: u32, oklab: bool) -> vec3f {
  var color = vec3f(0.0);
  var total_weight = 0.0;

  for (var i = 0u; i < count; i++) {
    let w = get_gauss_weight(uv_aspect, uv, blobs[i], i, aspect);
    color += to_blend_space(blobs[i].color, oklab) * w;
    total_weight += w;
  }

  if (total_weight > 0.001) { color = color / total_weight; }
  return from_blend_space(color, oklab);
}

fn blend_metaball(uv_aspect: vec2f, uv: vec2f, aspect: f32, count: u32, k: f32, oklab: bool) -> vec3f {
  if (count == 0u) { return vec3f(0.0); }

  var combined_dist = get_blob_sdf(uv_aspect, uv, blobs[0], 0u, aspect);
  for (var i = 1u; i < count; i++) {
    let d = get_blob_sdf(uv_aspect, uv, blobs[i], i, aspect);
    combined_dist = smin(combined_dist, d, k);
  }

  var color = vec3f(0.0);
  var total_weight = 0.0;
  for (var i = 0u; i < count; i++) {
    let d = get_blob_sdf(uv_aspect, uv, blobs[i], i, aspect);
    let w = 1.0 / (1.0 + max(d, 0.0) * 8.0);
    let w2 = w * w;
    color += to_blend_space(blobs[i].color, oklab) * w2;
    total_weight += w2;
  }

  if (total_weight > 0.001) { color = color / total_weight; }
  color = from_blend_space(color, oklab);

  let edge = 0.02;
  let alpha = 1.0 - smoothstep(-edge, edge * 2.0, combined_dist);
  return mix(vec3f(0.02), color, alpha);
}

@fragment
fn fs_main(in: VSOutput) -> @location(0) vec4f {
  let aspect = params.resolution.x / params.resolution.y;
  let uv = in.uv;
  let uv_aspect = vec2f(uv.x * aspect, uv.y);
  let count = u32(params.blob_count);
  let oklab = params.color_space > 0.5;

  var color: vec3f;
  if (params.blend_mode < 0.5) {
    color = blend_gaussian(uv_aspect, uv, aspect, count, oklab);
  } else {
    color = blend_metaball(uv_aspect, uv, aspect, count, params.goo, oklab);
  }

  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
