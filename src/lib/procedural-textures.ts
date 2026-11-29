import * as THREE from "three";

/** Seeded value noise and fractal sums, so every visit draws the same surfaces. */
function makeNoise(seed: number) {
  const size = 256, perm = new Uint8Array(size * 2), values = new Float32Array(size);
  let s = seed >>> 0;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < size; i++) { perm[i] = i; values[i] = rand(); }
  for (let i = size - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [perm[i], perm[j]] = [perm[j]!, perm[i]!]; }
  for (let i = 0; i < size; i++) perm[i + size] = perm[i]!;
  const fade = (t: number) => t * t * (3 - 2 * t);
  /** Tileable 2D value noise with integer `period` cells across the tile. */
  const noise = (x: number, y: number, period: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const w = (a: number) => ((a % period) + period) % period;
    const v = (i: number, j: number) => values[perm[(perm[w(i) & 255]! + w(j)) & 255]!]!;
    const u = fade(xf), t = fade(yf);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * t + (a - b - c + d) * u * t;
  };
  /** Fractal sum over `octaves`, tileable across a [0,1) square. */
  const fbm = (x: number, y: number, base: number, octaves: number, gain = .5) => {
    let sum = 0, amp = 1, norm = 0, f = base;
    for (let o = 0; o < octaves; o++) { sum += amp * noise(x * f, y * f, f); norm += amp; amp *= gain; f *= 2; }
    return sum / norm;
  };
  return { fbm, rand };
}

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  return { c, g, img: g.createImageData(size, size) };
}
function texture(c: HTMLCanvasElement, srgb: boolean, repeat: number) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Tangent-space normal map from a tileable height field. */
function normalMap(height: Float32Array, size: number, strength: number, repeat: number) {
  const { c, g, img } = canvas(size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const n = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    img.data[i] = (-dx / n * .5 + .5) * 255; img.data[i + 1] = (dy / n * .5 + .5) * 255; img.data[i + 2] = (1 / n * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return texture(c, false, repeat);
}

export type SurfaceMaps = { map: THREE.Texture; roughnessMap: THREE.Texture; normalMap: THREE.Texture };

/**
 * Matte cement screed poured in one piece: cloudy grey with soft trowel swirls, fine sand
 * grain, a few pores and faint stains. No joints, no polish.
 */
export function concreteMaps(size = 1024, repeat = 4): SurfaceMaps {
  const { fbm, rand } = makeNoise(7);
  const height = new Float32Array(size * size);
  const color = canvas(size), rough = canvas(size);
  const specks: [number, number, number][] = Array.from({ length: 2600 }, () => [rand(), rand(), rand()]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const cloud = fbm(u, v, 3, 6, .55), swirl = fbm(u + cloud * .15, v - cloud * .1, 12, 3), grain = fbm(u, v, 128, 2);
    let tone = .62 + (cloud - .5) * .22 + (swirl - .5) * .07 + (grain - .5) * .05;
    const stain = fbm(u + .3, v + .7, 2, 4);
    if (stain > .62) tone -= (stain - .62) * .35;
    height[i] = grain * .5 + swirl * .3;
    const k = i * 4;
    color.img.data[k] = Math.min(255, tone * 236); color.img.data[k + 1] = Math.min(255, tone * 233); color.img.data[k + 2] = Math.min(255, tone * 226); color.img.data[k + 3] = 255;
    // Unsealed cement: matte everywhere, a touch smoother where the trowel burnished it.
    const r = .86 - (swirl - .5) * .12 + (fbm(u, v, 6, 3) - .5) * .1 + (grain - .5) * .08;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = Math.max(0, Math.min(255, r * 255)); rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0);
  // Exposed aggregate: tiny light and dark stones.
  for (const [x, y, t] of specks) {
    // Sand grains and the odd air pore, low contrast.
    color.g.fillStyle = t > .5 ? `rgba(205,202,196,${.12 + t * .15})` : `rgba(80,78,74,${.12 + t * .2})`;
    color.g.beginPath(); color.g.arc(x * size, y * size, .5 + t * .9, 0, Math.PI * 2); color.g.fill();
  }
  rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, repeat), roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, .7, repeat) };
}

/** Grey asphalt with bitumen sheen and light chippings. */
export function asphaltMaps(size = 512, repeat = 30): SurfaceMaps {
  const { fbm, rand } = makeNoise(31);
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4;
    const g = fbm(u, v, 64, 3), c = fbm(u, v, 4, 4);
    const chip = rand() > .93 ? .18 : 0, tone = .24 + (g - .5) * .12 + (c - .5) * .08 + chip;
    height[i] = g + chip * 2;
    color.img.data[k] = tone * 255; color.img.data[k + 1] = tone * 252; color.img.data[k + 2] = tone * 250; color.img.data[k + 3] = 255;
    const r = .78 - chip * .5 + (c - .5) * .2;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = r * 255; rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0); rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, repeat), roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 2, repeat) };
}

/** Paris pavement: pale stone slabs in running courses. */
export function pavementMaps(size = 512, repeat = 12): SurfaceMaps {
  const { fbm } = makeNoise(53);
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4;
    const row = Math.floor(v * 4), shift = row % 2 ? .25 : 0, uu = (u + shift) * 2 % 1, vv = v * 4 % 1;
    const edge = Math.min(uu * size / 2, vv * size / 4, (1 - uu) * size / 2, (1 - vv) * size / 4), joint = edge < 1.5 ? 1 : 0;
    const n = fbm(u, v, 16, 4), slab = fbm(Math.floor(u * 2 + shift) / 2 + .1, row / 4 + .1, 2, 1);
    const tone = .66 + (n - .5) * .14 + (slab - .5) * .1 - joint * .3;
    height[i] = n * .4 - joint;
    color.img.data[k] = tone * 240; color.img.data[k + 1] = tone * 234; color.img.data[k + 2] = tone * 222; color.img.data[k + 3] = 255;
    const r = .7 + (n - .5) * .2 + joint * .2;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = Math.min(255, r * 255); rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0); rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, repeat), roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 1.5, repeat) };
}

/** White-painted plaster with a faint trowelled unevenness. */
export function plasterMaps(size = 512, repeat = 3): SurfaceMaps {
  const { fbm } = makeNoise(97);
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4;
    const n = fbm(u, v, 8, 5), tone = .93 + (n - .5) * .05;
    height[i] = n;
    color.img.data[k] = tone * 246; color.img.data[k + 1] = tone * 244; color.img.data[k + 2] = tone * 238; color.img.data[k + 3] = 255;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = (.86 + (n - .5) * .1) * 255; rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0); rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, repeat), roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 1.2, repeat) };
}

/**
 * One bay of a Haussmann facade, ground floor to cornice: dressed limestone courses, tall
 * French windows with dark glass catching the sky, and the wrought-iron balconies of the
 * second and fifth floors. `bays` windows across, `floors` storeys above the shopfronts.
 */
export function haussmannFacade(bays: number, floors: number, seed: number) {
  const { fbm, rand } = makeNoise(seed);
  const W = 128 * bays, ground = 200, storey = 150, H = ground + storey * floors;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const stone = [220 + rand() * 14, 208 + rand() * 12, 186 + rand() * 10];
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = fbm(x / 256, y / 256, 4, 4) - .5, k = (y * W + x) * 4, soot = Math.max(0, fbm(x / 512 + .3, y / 512, 2, 3) - .55) * .5;
    const course = y > ground && (y - ground) % 37 < 1.5 ? .9 : 1, block = (Math.floor((y - ground) / 37) % 2 ? x + 40 : x) % 110 < 1.2 ? .93 : 1;
    const f = (1 + n * .12 - soot) * course * block;
    img.data[k] = stone[0]! * f; img.data[k + 1] = stone[1]! * f; img.data[k + 2] = stone[2]! * f; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // Ground floor: rusticated stone and dark shopfronts with awnings.
  for (let y = 40; y < ground; y += 26) { g.fillStyle = "rgba(90,80,64,.35)"; g.fillRect(0, y, W, 2); }
  for (let b = 0; b < bays; b++) {
    const x = b * 128;
    g.fillStyle = "#1d2124"; g.fillRect(x + 14, 40, 100, ground - 40);
    const glass = g.createLinearGradient(0, 40, 0, ground);
    glass.addColorStop(0, "rgba(150,170,180,.55)"); glass.addColorStop(1, "rgba(40,48,52,.2)");
    g.fillStyle = glass; g.fillRect(x + 18, 70, 92, ground - 74);
    g.fillStyle = ["#5b2a2a", "#22392e", "#2b3346", "#6b5a3a"][Math.floor(rand() * 4)]!;
    g.fillRect(x + 10, 40, 108, 26);
  }
  // Storeys: French windows with stone surrounds, sills and the balcony lines.
  for (let f = 0; f < floors; f++) {
    const top = H - ground - (f + 1) * storey, y0 = top + 26, h = storey - 48;
    for (let b = 0; b < bays; b++) {
      const x = b * 128 + 34;
      g.fillStyle = "rgba(255,250,236,.35)"; g.fillRect(x - 8, y0 - 10, 76, h + 18);
      const pane = g.createLinearGradient(0, y0, 0, y0 + h);
      const sky = 150 + rand() * 50;
      pane.addColorStop(0, `rgb(${sky * .72},${sky * .82},${sky * .92})`); pane.addColorStop(.55, "#26303a"); pane.addColorStop(1, "#1a1f24");
      g.fillStyle = pane; g.fillRect(x, y0, 60, h);
      // A few windows have their curtains drawn or shutters folded.
      if (rand() > .7) { g.fillStyle = "rgba(235,228,210,.75)"; g.fillRect(x + 4, y0 + 4, 24, h - 8); }
      g.fillStyle = "#e9e1cf"; g.fillRect(x + 28, y0, 4, h); g.fillRect(x, y0 + h * .32, 60, 3);
      g.fillStyle = "rgba(60,52,40,.5)"; g.fillRect(x - 10, y0 + h + 6, 80, 4);
      // Individual railings on the other floors.
      if (f !== 1 && f !== 4) {
        g.strokeStyle = "#151515"; g.lineWidth = 1.5;
        g.strokeRect(x + 2, y0 + h - 30, 56, 28);
        for (let r = 6; r < 56; r += 6) { g.beginPath(); g.moveTo(x + 2 + r, y0 + h - 30); g.lineTo(x + 2 + r, y0 + h - 2); g.stroke(); }
      }
    }
    if (f === 1 || f === 4) {
      // Continuous wrought-iron balcony on a moulded slab.
      const y = top + storey - 22;
      g.fillStyle = "rgba(70,60,45,.55)"; g.fillRect(0, y + 2, W, 7);
      g.strokeStyle = "#141414"; g.lineWidth = 2; g.strokeRect(0, y - 34, W, 34);
      for (let r = 0; r < W; r += 7) { g.beginPath(); g.moveTo(r, y - 34); g.lineTo(r, y); g.stroke(); }
      g.lineWidth = 1;
      for (let r = 0; r < W; r += 28) { g.beginPath(); g.arc(r + 14, y - 17, 9, 0, Math.PI * 2); g.stroke(); }
    }
    // String course between storeys.
    g.fillStyle = "rgba(120,104,80,.35)"; g.fillRect(0, top + storey - 3, W, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { texture: t, aspect: W / H, groundRatio: ground / H };
}

/**
 * Industrial two-pack enamel over cast metal: fine orange-peel ripple in the clear coat and
 * a slightly uneven satin sheen, with the odd dust speck. Tileable; pair with clearcoat.
 */
export function paintMaps(size = 512, repeat = 6): { roughnessMap: THREE.Texture; normalMap: THREE.Texture } {
  const { fbm, rand } = makeNoise(131);
  const height = new Float32Array(size * size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4;
    const peel = fbm(u, v, 24, 3, .45), sheen = fbm(u, v, 3, 3);
    height[i] = peel;
    const r = .42 + (sheen - .5) * .14 + (peel - .5) * .06 + (rand() > .9985 ? .3 : 0);
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = Math.min(255, r * 255); rough.img.data[k + 3] = 255;
  }
  rough.g.putImageData(rough.img, 0, 0);
  return { roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 2.2, repeat) };
}
