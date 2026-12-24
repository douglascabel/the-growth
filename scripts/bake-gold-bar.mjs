// Bakes the supplied high-detail gold bar into a light render asset:
//  - gold-bar-base.glb: the bar's smooth convex hull (no stamping), scene frame, metres
//  - gold-bar-relief.png: the stamped top (inscription and logo) as a height map
//  - gold-bar-cavity.png: occlusion of the stamped recesses, so the lettering reads
// The stamping is ~0.1 mm detail: no real-time mesh can carry it, a texture can.
// Usage: node scripts/bake-gold-bar.mjs
import fs from "node:fs";
import zlib from "node:zlib";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ConvexHull } from "three/examples/jsm/math/ConvexHull.js";

const SOURCE = "public/models/gold-bar/gold-bar.glb";
const OUT = "public/models/gold-bar/";
// Same as BAR in src/lib/growth-sim.ts: length X, height Y (stamped top +Y), width Z.
const BAR = { L: 0.155, W: 0.06214, H: 0.04145 };
const TEX_W = 2048, TEX_H = 1024;

const buffer = fs.readFileSync(SOURCE);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await new Promise((resolve, reject) =>
  loader.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), "", resolve, reject));
gltf.scene.updateMatrixWorld(true);
let mesh;
gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);

// The source lies with its width on Y and its stamped top facing -Z: turn it face up.
geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
geometry.computeBoundingBox();
const box = geometry.boundingBox, size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
geometry.translate(-centre.x, -centre.y, -centre.z);
geometry.scale(BAR.L / size.x, BAR.H / size.y, BAR.W / size.z);
const position = geometry.getAttribute("position");
const index = geometry.index ? geometry.index.array : Uint32Array.from({ length: position.count }, (_, i) => i);
console.log(`source: ${position.count} vertices, ${index.length / 3} triangles`);

// ---- Smooth base: the convex hull keeps the tapered, rounded bar and drops the stamping.
const points = [];
for (let i = 0; i < position.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(position, i));
const hull = new ConvexHull().setFromPoints(points);
const hullPositions = [];
for (const face of hull.faces) {
  let edge = face.edge;
  const ring = [];
  do { ring.push(edge.head().point); edge = edge.next; } while (edge !== face.edge);
  for (let i = 1; i < ring.length - 1; i++) for (const p of [ring[0], ring[i], ring[i + 1]]) hullPositions.push(p.x, p.y, p.z);
}
writeGlb(OUT + "gold-bar-base.glb", new Float32Array(hullPositions));
console.log(`base: ${hullPositions.length / 9} triangles`);

// ---- Height field of the top: rasterize every upward-facing triangle near the top.
const height = new Float32Array(TEX_W * TEX_H).fill(-Infinity);
const toU = (x) => (x / BAR.L + 0.5) * (TEX_W - 1), toV = (z) => (z / BAR.W + 0.5) * (TEX_H - 1);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
for (let t = 0; t < index.length; t += 3) {
  a.fromBufferAttribute(position, index[t]); b.fromBufferAttribute(position, index[t + 1]); c.fromBufferAttribute(position, index[t + 2]);
  if (Math.max(a.y, b.y, c.y) < BAR.H / 2 - 0.004) continue;
  n.subVectors(b, a).cross(c.clone().sub(a));
  if (n.y <= 0) continue;
  const ax = toU(a.x), ay = toV(a.z), bx = toU(b.x), by = toV(b.z), cx = toU(c.x), cy = toV(c.z);
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-12) continue;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(TEX_W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(TEX_H - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
    const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
    const w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
    const w2 = 1 - w0 - w1;
    if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
    const h = w0 * a.y + w1 * b.y + w2 * c.y, k = py * TEX_W + px;
    if (h > height[k]) height[k] = h;
  }
}

// Relief = height against the local surface. The top is gently domed, so a single plane
// would bury shallow lettering; a masked blur follows the dome but not the stamping.
const samples = Array.from(height).filter((h) => h > BAR.H / 2 - 0.003).sort((p, q) => p - q);
const plane = samples[Math.floor(samples.length * 0.9)];
// Only the flat top carries stamping; the rounded rim and the sides stay flat.
const onTop = new Float32Array(TEX_W * TEX_H);
for (let k = 0; k < onTop.length; k++) onTop[k] = Number.isFinite(height[k]) && height[k] > plane - 0.0015 ? 1 : 0;
// The stamped strokes are holes in the source surface (no floor facing up): close them
// into the top region so they count as recesses rather than as off-face pixels.
const inner = erode(dilate(onTop, 14), 44);
// Fit the gentle dome of the top with a quadratic surface, ignoring the stamped strokes.
let use = inner.slice();
let coeffs = [plane, 0, 0, 0, 0, 0];
const terms = (x, y) => [1, x, y, x * x, y * y, x * y];
const surface = (k) => { const x = (k % TEX_W) / TEX_W - 0.5, y = Math.floor(k / TEX_W) / TEX_H - 0.5, t = terms(x, y); return t.reduce((sum, v, i) => sum + v * coeffs[i], 0); };
for (let pass = 0; pass < 4; pass++) {
  const A = Array.from({ length: 6 }, () => new Float64Array(6)), rhs = new Float64Array(6);
  for (let k = 0; k < use.length; k += 3) {
    if (!use[k] || !Number.isFinite(height[k])) continue;
    const t = terms((k % TEX_W) / TEX_W - 0.5, Math.floor(k / TEX_W) / TEX_H - 0.5);
    for (let i = 0; i < 6; i++) { rhs[i] += t[i] * height[k]; for (let j = 0; j < 6; j++) A[i][j] += t[i] * t[j]; }
  }
  coeffs = solve(A, rhs);
  // Keep only pixels on the dome itself for the next pass: strokes sit well below it.
  for (let k = 0; k < use.length; k++) use[k] = inner[k] && Number.isFinite(height[k]) && Math.abs(height[k] - surface(k)) < 0.00006 ? 1 : 0;
}
// Strokes are 0.1-0.3 mm deep, the logo deeper. Keep the range tight so the lettering uses
// the whole 8-bit scale; the dead band drops the source's faint 0.03 mm tessellation rings.
const DEEPEST = 0.0003, DEAD = 0.00006;
const relief = new Float32Array(TEX_W * TEX_H);
const fade = boxBlur(inner, 6);
let raised = 0, sunk = 0;
for (let k = 0; k < relief.length; k++) {
  const d = !inner[k] ? 0 : Number.isFinite(height[k]) ? height[k] - surface(k) : -DEEPEST - DEAD;
  const r = d < -DEAD ? Math.max(-DEEPEST, d + DEAD) * fade[k] : 0;
  relief[k] = r;
  if (r > 0) raised++; else if (r < 0) sunk++;
}
console.log(`top at ${(plane * 1000).toFixed(3)} mm, ${raised} raised and ${sunk} recessed pixels`);
let span = 0;
for (const r of relief) span = Math.max(span, Math.abs(r));
span ||= 1;

function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function dilate(mask, r) {
  const blur = boxBlur(mask, r), out = new Float32Array(mask.length);
  for (let k = 0; k < mask.length; k++) out[k] = blur[k] > 0.001 ? 1 : 0;
  return out;
}
function erode(mask, r) {
  // A pixel stays only if its whole neighbourhood is on the top (box blur == 1).
  const blur = boxBlur(mask, r), out = new Float32Array(mask.length);
  for (let k = 0; k < mask.length; k++) out[k] = blur[k] > 0.999 ? 1 : 0;
  return out;
}
function maskedBlur(values, mask, r) {
  const v = boxBlur(boxBlur(values, r), r), m = boxBlur(boxBlur(mask, r), r), out = new Float32Array(values.length);
  for (let k = 0; k < out.length; k++) out[k] = m[k] > 1e-6 ? v[k] / m[k] : 0;
  return out;
}

// 8-bit height, 128 = the flat top. Three's bumpMap only uses its gradient.
const heightPixels = new Uint8Array(TEX_W * TEX_H);
for (let k = 0; k < relief.length; k++) heightPixels[k] = Math.max(0, Math.min(255, Math.round(128 + (relief[k] / span) * 127)));
writePng("src/assets/gold-bar-relief.png", heightPixels, TEX_W, TEX_H);

// Cavity: how far a pixel sits below its blurred surroundings, so recessed strokes darken.
const blurred = boxBlur(boxBlur(relief, 6), 6);
const cavity = new Uint8Array(TEX_W * TEX_H);
for (let k = 0; k < relief.length; k++) {
  const depth = Math.max(0, blurred[k] - relief[k]) / span;
  cavity[k] = Math.round(255 * Math.max(0.35, 1 - 1.6 * depth));
}
writePng("src/assets/gold-bar-cavity.png", cavity, TEX_W, TEX_H);
console.log(`maps: ${TEX_W}x${TEX_H}, relief span ${(span * 1000).toFixed(3)} mm`);

function boxBlur(src, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
    let s = 0, m = 0;
    for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < TEX_W) { s += src[y * TEX_W + xx]; m++; } }
    tmp[y * TEX_W + x] = s / m;
  }
  for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
    let s = 0, m = 0;
    for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < TEX_H) { s += tmp[yy * TEX_W + x]; m++; } }
    out[y * TEX_W + x] = s / m;
  }
  return out;
}

function writePng(file, gray, w, h) {
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; Buffer.from(gray.buffer, gray.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1); }
  const crcTable = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 0;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
}

function writeGlb(file, positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { min[i % 3] = Math.min(min[i % 3], positions[i]); max[i % 3] = Math.max(max[i % 3], positions[i]); }
  const bin = Buffer.from(positions.buffer);
  const json = Buffer.from(JSON.stringify({
    asset: { version: "2.0", generator: "the-growth bake-gold-bar" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "GoldBarBase" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3", min, max }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }], buffers: [{ byteLength: bin.length }],
  }));
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const j = pad(json, 0x20), d = pad(bin, 0);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + d.length, 8);
  const ch = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  fs.writeFileSync(file, Buffer.concat([head, ch(j.length, 0x4e4f534a), j, ch(d.length, 0x004e4942), d]));
}
