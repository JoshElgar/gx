/**
 * Sample representative colors from an image using simplified k-means.
 * Returns an array of [r, g, b] values normalized to [0, 1].
 */
export async function sampleColorsFromImage(
  file: File,
  numColors: number
): Promise<[number, number, number][]> {
  const img = await loadImage(file);
  const pixels = getPixels(img, 200); // downsample to max 200px wide
  return kMeans(pixels, numColors, 20);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function getPixels(img: HTMLImageElement, maxSize: number): [number, number, number][] {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  canvas.width = Math.floor(img.width * scale);
  canvas.height = Math.floor(img.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  const pixels: [number, number, number][] = [];
  // Sample every 4th pixel to speed things up
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const a = data[i + 3] / 255;
    if (a > 0.5) {
      pixels.push([r, g, b]);
    }
  }
  return pixels;
}

function kMeans(
  pixels: [number, number, number][],
  k: number,
  iterations: number
): [number, number, number][] {
  if (pixels.length === 0) return [[0.5, 0.5, 0.5]];
  if (pixels.length <= k) return pixels;

  // Initialize centroids using k-means++ style
  const centroids: [number, number, number][] = [];
  centroids.push(pixels[Math.floor(Math.random() * pixels.length)]);

  for (let c = 1; c < k; c++) {
    // Pick the pixel furthest from existing centroids
    let maxDist = 0;
    let bestIdx = 0;
    for (let i = 0; i < pixels.length; i++) {
      let minD = Infinity;
      for (const cent of centroids) {
        const d = colorDist(pixels[i], cent);
        if (d < minD) minD = d;
      }
      if (minD > maxDist) {
        maxDist = minD;
        bestIdx = i;
      }
    }
    centroids.push([...pixels[bestIdx]]);
  }

  // Iterate
  for (let iter = 0; iter < iterations; iter++) {
    const sums: [number, number, number][] = centroids.map(() => [0, 0, 0]);
    const counts = new Array(k).fill(0);

    for (const px of pixels) {
      let minD = Infinity;
      let minIdx = 0;
      for (let c = 0; c < k; c++) {
        const d = colorDist(px, centroids[c]);
        if (d < minD) {
          minD = d;
          minIdx = c;
        }
      }
      sums[minIdx][0] += px[0];
      sums[minIdx][1] += px[1];
      sums[minIdx][2] += px[2];
      counts[minIdx]++;
    }

    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c][0] = sums[c][0] / counts[c];
        centroids[c][1] = sums[c][1] / counts[c];
        centroids[c][2] = sums[c][2] / counts[c];
      }
    }
  }

  return centroids;
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}
