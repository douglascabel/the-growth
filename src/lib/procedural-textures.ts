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
  /**
   * Fractal value noise over a whole picture, tileable across [0,1): `octaves` layers from `base` cells
   * up. Coordinates come per column and per row, so each column's lattice cells and blends
   * are worked out once, not again for every pixel.
   */
  const field = (us: ArrayLike<number>, vs: ArrayLike<number>, base: number, octaves: number, gain = .5) => {
    const W = us.length, H = vs.length, out = new Float32Array(W * H), x0 = new Int32Array(W), x1 = new Int32Array(W), fx = new Float32Array(W);
    let amp = 1, norm = 0, f = base;
    for (let o = 0; o < octaves; o++) {
      const w = (a: number) => ((a % f) + f) % f;
      for (let x = 0; x < W; x++) { const t = us[x]! * f, i = Math.floor(t); x0[x] = perm[w(i) & 255]!; x1[x] = perm[w(i + 1) & 255]!; fx[x] = fade(t - i); }
      for (let y = 0; y < H; y++) {
        const t = vs[y]! * f, j = Math.floor(t), j0 = w(j), j1 = w(j + 1), fy = fade(t - j), row = y * W;
        for (let x = 0; x < W; x++) {
          const p = x0[x]!, q = x1[x]!, a = values[perm[(p + j0) & 255]!]!, b = values[perm[(q + j0) & 255]!]!, c = values[perm[(p + j1) & 255]!]!, d = values[perm[(q + j1) & 255]!]!;
          const head = a + (b - a) * fx[x]!, foot = c + (d - c) * fx[x]!;
          out[row + x] = out[row + x]! + amp * (head + (foot - head) * fy);
        }
      }
      norm += amp; amp *= gain; f *= 2;
    }
    for (let i = 0; i < out.length; i++) out[i] = out[i]! / norm;
    return out;
  };
  return { field, rand };
}
/** Pixel positions 0 to 1 across a tile. */
const ramp = (size: number, map: (t: number) => number = t => t) => Float64Array.from({ length: size }, (_, i) => map(i / size));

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
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = y * size, dx = (height[row + (x + 1) % size]! - height[row + (x + size - 1) % size]!) * strength;
    const dy = (height[(y + 1) % size * size + x]! - height[(y + size - 1) % size * size + x]!) * strength;
    const n = Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
    img.data[i] = (-dx / n * .5 + .5) * 255; img.data[i + 1] = (dy / n * .5 + .5) * 255; img.data[i + 2] = (1 / n * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return texture(c, false, repeat);
}

export type SurfaceMaps = { map: THREE.Texture; roughnessMap: THREE.Texture; normalMap: THREE.Texture };

/** Grey asphalt with bitumen sheen and light chippings. */
export function asphaltMaps(size = 512, repeat = 30): SurfaceMaps {
  const { field, rand } = makeNoise(31), at = ramp(size), fine = field(at, at, 64, 3), broad = field(at, at, 4, 4);
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4;
    const g = fine[i]!, c = broad[i]!;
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
  const { field } = makeNoise(53), at = ramp(size), grain = field(at, at, 16, 4);
  const slabs = [0, .25].map(shift => field(ramp(size, u => Math.floor(u * 2 + shift) / 2 + .1), ramp(size, v => Math.floor(v * 4) / 4 + .1), 2, 1));
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4;
    const row = Math.floor(v * 4), shift = row % 2 ? .25 : 0, uu = (u + shift) * 2 % 1, vv = v * 4 % 1;
    const edge = Math.min(uu * size / 2, vv * size / 4, (1 - uu) * size / 2, (1 - vv) * size / 4), joint = edge < 1.5 ? 1 : 0;
    const n = grain[i]!, slab = slabs[row % 2]![i]!;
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
  const { field } = makeNoise(97), at = ramp(size), trowel = field(at, at, 8, 5);
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4;
    const n = trowel[i]!, tone = .93 + (n - .5) * .05;
    height[i] = n;
    color.img.data[k] = tone * 246; color.img.data[k + 1] = tone * 244; color.img.data[k + 2] = tone * 238; color.img.data[k + 3] = 255;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = (.86 + (n - .5) * .1) * 255; rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0); rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, repeat), roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 1.2, repeat) };
}

/** Metres covered by one tile of the ashlar maps: six courses of dressed stone. */
export const ASHLAR_TILE = 2.7;
/** Paris limestone: 45 cm courses with staggered joints, each block its own shade, faintly streaked. */
export function ashlarMaps(size = 1024): SurfaceMaps {
  const { field, rand } = makeNoise(73), courses = 6, blocks = 3, at = ramp(size);
  const grains = field(at, at, 48, 3), stains = field(at, at, 3, 4), streaks = field(ramp(size, u => u * 3 % 1), ramp(size, v => v * .5), 24, 2);
  const shade = Array.from({ length: courses * blocks }, () => rand());
  const height = new Float32Array(size * size), color = canvas(size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, k = i * 4, row = Math.floor(v * courses), uu = (u * blocks + (row % 2) * .5) % blocks, col = Math.floor(uu);
    const fx = uu - col, fy = v * courses - row, edge = Math.min(Math.min(fx, 1 - fx) * size / blocks, Math.min(fy, 1 - fy) * size / courses), joint = Math.max(0, 1 - edge / 2.4);
    const grain = grains[i]! - .5, stain = stains[i]! - .5, streak = streaks[i]! - .5;
    const tone = .93 + (shade[row * blocks + col]! - .5) * .09 + grain * .1 + stain * .16 + streak * .05 - joint * .26;
    height[i] = grain * .5 - joint * 1.6;
    color.img.data[k] = tone * 255; color.img.data[k + 1] = tone * 252; color.img.data[k + 2] = tone * 247; color.img.data[k + 3] = 255;
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = 226; rough.img.data[k + 3] = 255;
  }
  color.g.putImageData(color.img, 0, 0); rough.g.putImageData(rough.img, 0, 0);
  return { map: texture(color.c, true, 1 / ASHLAR_TILE), roughnessMap: texture(rough.c, false, 1 / ASHLAR_TILE), normalMap: normalMap(height, size, 1.6, 1 / ASHLAR_TILE) };
}
function sheet(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  return { c, g: c.getContext("2d")! };
}
function picture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** What shows behind a flat's window, `kinds` side by side: dim rooms, curtains, blinds; last, closed shutters. */
export function windowAtlas(kinds: number) {
  const W = 128, H = 256, { c, g } = sheet(W * kinds, H), { rand } = makeNoise(401);
  const curtain = (x: number, w: number, tone: string) => {
    g.fillStyle = tone; g.fillRect(x, 0, w, H);
    for (let k = 0; k < w; k += 5) { g.fillStyle = `rgba(30,26,20,${.05 + rand() * .22})`; g.fillRect(x + k, 0, 2 + rand() * 2, H); }
  };
  for (let i = 0; i < kinds; i++) {
    const x = i * W, room = g.createLinearGradient(0, 0, 0, H);
    room.addColorStop(0, i % 3 ? "#2c2a27" : "#3a352d"); room.addColorStop(.2, "#1c1b1a"); room.addColorStop(1, "#0c0c0d");
    g.save(); g.beginPath(); g.rect(x, 0, W, H); g.clip();
    g.fillStyle = room; g.fillRect(x, 0, W, H);
    if (i === kinds - 1) {
      // Folding metal shutters.
      g.fillStyle = "#c9c4b6"; g.fillRect(x, 0, W, H);
      for (let y = 0; y < H; y += 6) { g.fillStyle = "rgba(60,54,44,.45)"; g.fillRect(x, y, W, 2); }
      for (const k of [0, .25, .5, .75]) { g.fillStyle = "#8d877a"; g.fillRect(x + k * W, 0, 3, H); }
    } else {
      if (i === 1 || i === 4) { curtain(x, 34, "#b9b1a0"); curtain(x + W - 34, 34, "#b9b1a0"); }
      if (i === 2) curtain(x, W, "#a9a69d");
      if (i === 3) { curtain(x, 26, "#6e5a4a"); curtain(x + W - 26, 26, "#6e5a4a"); const lamp = g.createRadialGradient(x + 78, 120, 2, x + 78, 120, 60); lamp.addColorStop(0, "rgba(255,214,140,.95)"); lamp.addColorStop(1, "rgba(255,190,110,0)"); g.fillStyle = lamp; g.fillRect(x, 40, W, 180); }
      if (i === 5) { g.fillStyle = "#cfcabb"; g.fillRect(x, 0, W, 96); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x, 94, W, 4); }
      if (i === 6) { g.fillStyle = "#4a4338"; g.fillRect(x + 16, 60, 44, 66); g.fillStyle = "#24302a"; for (let k = 0; k < 14; k++) { g.beginPath(); g.ellipse(x + 92 + (rand() - .5) * 34, 190 + (rand() - .5) * 60, 9, 4, rand() * 3, 0, 7); g.fill(); } }
    }
    g.restore();
  }
  return picture(c);
}
/** Lit shop windows: shelves, goods and pendant lamps behind the glass. */
export function shopAtlas(kinds: number) {
  const W = 256, H = 256, { c, g } = sheet(W * kinds, H), { rand } = makeNoise(733);
  const goods = [["#c98a4a", "#e0b070", "#8a5226"], ["#8a2f3a", "#d8c9a8", "#2f4a42"], ["#d9d6cc", "#b7a98c", "#3c4a5c"], ["#5d7a44", "#a7b86a", "#c9603a"]];
  for (let i = 0; i < kinds; i++) {
    const x = i * W, room = g.createLinearGradient(0, 0, 0, H);
    room.addColorStop(0, "#5a4630"); room.addColorStop(.5, "#3a2e22"); room.addColorStop(1, "#1a1613");
    g.save(); g.beginPath(); g.rect(x, 0, W, H); g.clip(); g.fillStyle = room; g.fillRect(x, 0, W, H);
    for (const shelf of [96, 146, 200]) {
      g.fillStyle = "#6b5236"; g.fillRect(x + 8, shelf, W - 16, 5);
      for (let k = 14; k < W - 24;) { const w = 7 + rand() * 15, h = 10 + rand() * 26; g.fillStyle = goods[i % 4]![Math.floor(rand() * 3)]!; g.globalAlpha = .55 + rand() * .4; g.fillRect(x + k, shelf - h, w, h); g.globalAlpha = 1; k += w + 1 + rand() * 9; }
    }
    for (const k of [.2, .5, .8]) { const l = g.createRadialGradient(x + k * W, 34, 2, x + k * W, 34, 54); l.addColorStop(0, "rgba(255,226,170,1)"); l.addColorStop(.15, "rgba(255,205,130,.7)"); l.addColorStop(1, "rgba(255,190,110,0)"); g.fillStyle = l; g.fillRect(x, 0, W, 110); }
    g.fillStyle = "rgba(12,12,14,.45)"; g.fillRect(x, 214, W, 42);
    g.restore();
  }
  return picture(c);
}
/** One metre of wrought-iron balcony: bars between two rails, with scrolls and a ring. */
export function railingTexture() {
  const S = 256, { c, g } = sheet(S, S);
  g.strokeStyle = g.fillStyle = "#121416"; g.lineCap = "round";
  for (const [y, h] of [[4, 9], [54, 6], [206, 6], [244, 10]] as const) g.fillRect(0, y, S, h);
  g.lineWidth = 7; for (let x = 16; x < S; x += 32) { g.beginPath(); g.moveTo(x, 54); g.lineTo(x, 250); g.stroke(); }
  g.lineWidth = 5; for (let x = 32; x < S; x += 64) { g.beginPath(); g.arc(x, 33, 15, 0, 7); g.stroke(); }
  g.lineWidth = 6;
  for (const x of [64, 192]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, 78); g.bezierCurveTo(x + s * 44, 92, x + s * 40, 132, x + s * 10, 128); g.stroke(); g.beginPath(); g.moveTo(x, 188); g.bezierCurveTo(x + s * 44, 174, x + s * 40, 134, x + s * 10, 138); g.stroke(); }
  const t = picture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
/** Rolled zinc roofing: standing seams every 50 cm and dull weathering. */
export function zincTexture() {
  const S = 256, { c, g } = sheet(S, S), { rand } = makeNoise(907);
  g.fillStyle = "#e4e6e8"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rand() > .5 ? "255,255,255" : "70,78,86"},${rand() * .09})`; g.fillRect(rand() * S, rand() * S, 6 + rand() * 40, 20 + rand() * 120); }
  for (const x of [0, 128]) { g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(x, 0, 5, S); g.fillStyle = "rgba(30,34,40,.75)"; g.fillRect(x + 5, 0, 7, S); }
  g.fillStyle = "rgba(40,44,50,.4)"; g.fillRect(0, 126, S, 3);
  const t = picture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/**
 * Industrial two-pack enamel over cast metal: fine orange-peel ripple in the clear coat and
 * a slightly uneven satin sheen, with the odd dust speck. Tileable; pair with clearcoat.
 */
export function paintMaps(size = 512, repeat = 6): { roughnessMap: THREE.Texture; normalMap: THREE.Texture } {
  const { field, rand } = makeNoise(131), at = ramp(size), peels = field(at, at, 24, 3, .45), sheens = field(at, at, 3, 3);
  const height = new Float32Array(size * size), rough = canvas(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4;
    const peel = peels[i]!, sheen = sheens[i]!;
    height[i] = peel;
    const r = .42 + (sheen - .5) * .14 + (peel - .5) * .06 + (rand() > .9985 ? .3 : 0);
    rough.img.data[k] = rough.img.data[k + 1] = rough.img.data[k + 2] = Math.min(255, r * 255); rough.img.data[k + 3] = 255;
  }
  rough.g.putImageData(rough.img, 0, 0);
  return { roughnessMap: texture(rough.c, false, repeat), normalMap: normalMap(height, size, 2.2, repeat) };
}

/** Slow ripples of drawn window glass, for the panes' reflections. */
export function oldGlassNormal(size = 256) {
  const at = ramp(size);
  return normalMap(makeNoise(211).field(at, at, 3, 2).map(h => h * 18), size, 1, 1);
}
