// Simplex 2D noise - adapted from Ashima Arts (MIT license)
// https://gist.github.com/munrocket/236ed5ba7e409b8bdf1ff6eca5dcdc39

fn mod289_3(x: vec3f) -> vec3f {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

fn mod289_2(x: vec2f) -> vec2f {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

fn permute(x: vec3f) -> vec3f {
  return mod289_3(((x * 34.0) + 1.0) * x);
}

fn snoise2(v: vec2f) -> f32 {
  let C = vec4f(
    0.211324865405187,   // (3.0 - sqrt(3.0)) / 6.0
    0.366025403784439,   // 0.5 * (sqrt(3.0) - 1.0)
    -0.577350269189626,  // -1.0 + 2.0 * C.x
    0.024390243902439    // 1.0 / 41.0
  );

  // First corner
  var i = floor(v + dot(v, C.yy));
  let x0 = v - i + dot(i, C.xx);

  // Other corners
  var i1: vec2f;
  if (x0.x > x0.y) {
    i1 = vec2f(1.0, 0.0);
  } else {
    i1 = vec2f(0.0, 1.0);
  }

  var x12 = x0.xyxy + C.xxzz;
  x12 = vec4f(x12.xy - i1, x12.zw);

  // Permutations
  i = mod289_2(i);
  let p = permute(permute(i.y + vec3f(0.0, i1.y, 1.0)) + i.x + vec3f(0.0, i1.x, 1.0));

  var m = max(vec3f(0.5) - vec3f(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3f(0.0));
  m = m * m;
  m = m * m;

  // Gradients
  let x = 2.0 * fract(p * C.www) - 1.0;
  let h = abs(x) - 0.5;
  let ox = floor(x + 0.5);
  let a0 = x - ox;

  m = m * (1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h));

  let g = vec3f(
    a0.x * x0.x + h.x * x0.y,
    a0.y * x12.x + h.y * x12.y,
    a0.z * x12.z + h.z * x12.w
  );

  return 130.0 * dot(m, g);
}

// Curl noise from 2D simplex noise
// Returns a divergence-free 2D vector field
fn curlNoise(p: vec2f) -> vec2f {
  let e = 0.001;
  let dx = snoise2(vec2f(p.x + e, p.y)) - snoise2(vec2f(p.x - e, p.y));
  let dy = snoise2(vec2f(p.x, p.y + e)) - snoise2(vec2f(p.x, p.y - e));
  return vec2f(dy, -dx) / (2.0 * e);
}

// FBM curl noise with octaves
fn curlNoiseFBM(p: vec2f, octaves: u32) -> vec2f {
  var result = vec2f(0.0);
  var amplitude = 1.0;
  var frequency = 1.0;
  var total_amplitude = 0.0;
  let safe_octaves = min(octaves, 8u);

  for (var i = 0u; i < safe_octaves; i++) {
    result += curlNoise(p * frequency) * amplitude;
    total_amplitude += amplitude;
    amplitude *= 0.5;
    frequency *= 2.0;
  }

  return result / total_amplitude;
}
