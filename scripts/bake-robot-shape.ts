/**
 * Bakes `src/lib/robot-shape.json`: the robot as solid pieces for the physics, so falling gold
 * meets the machine you see. Each axis's parts are cut in two, again and again, wherever that
 * fits the outline better, and every piece becomes a convex hull. Points are millimetres in the
 * solver's rest frame (`growth-sim.ts`), like `ARM`. Needs draco3d (see `optimize-robot.mjs`).
 *
 *   bun scripts/bake-robot-shape.ts
 *
 * Re-run it when the robot model changes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import draco3d from "draco3d";
import * as THREE from "three";
import { ConvexHull } from "three/examples/jsm/math/ConvexHull.js";
import { GRIPPER_SCALE, ROBOT_MODEL_YAW } from "../src/lib/growth-sim";

const AXES = ["Base", "A1", "A2", "A3", "A4", "A5", "A6"];
const HIDDEN = new Set(["Clamp.lever", "A6-Lever", "TXT-A1", "TXTA2", "TXTA3", "TXTA4", "TXTA5", "TXTA6"]);
/** Stop cutting below this size (m), or when it takes away less than this share of the volume. */
const SMALLEST = .07, WORTH = .05;

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
const file = readFileSync(new URL("../src/assets/kuka-kr16-r2010.light.glb", import.meta.url));
const jsonLength = file.readUInt32LE(12), gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString()), bin = file.subarray(28 + jsonLength);
const codec = await draco3d.createDecoderModule({}), decoder = new codec.Decoder();
function triangles(primitive: { extensions: { KHR_draco_mesh_compression: { bufferView: number; attributes: { POSITION: number } } } }): Tri[] {
  const { bufferView, attributes } = primitive.extensions.KHR_draco_mesh_compression, view = gltf.bufferViews[bufferView];
  const data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), mesh = new codec.Mesh();
  decoder.DecodeArrayToMesh(new Int8Array(data), data.length, mesh);
  const values = new codec.DracoFloat32Array(), face = new codec.DracoInt32Array(), out: Tri[] = [];
  decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, attributes.POSITION), values);
  const at = (i: number) => new THREE.Vector3(values.GetValue(i * 3), values.GetValue(i * 3 + 1), values.GetValue(i * 3 + 2));
  for (let i = 0; i < mesh.num_faces(); i++) { decoder.GetFaceFromMesh(mesh, i, face); out.push([at(face.GetValue(0)), at(face.GetValue(1)), at(face.GetValue(2))]); }
  return out;
}
const parts = new Map<string, Tri[]>(AXES.map(a => [a, []]));
function walk(index: number, parent: THREE.Matrix4, axis: string) {
  const node = gltf.nodes[index];
  if (HIDDEN.has(node.name)) return;
  if (AXES.includes(node.name)) axis = node.name;
  const scale = new THREE.Vector3(...(node.scale ?? [1, 1, 1]));
  if (node.name === "robot contact surface") scale.multiplyScalar(GRIPPER_SCALE);
  const m = parent.clone().multiply(node.matrix ? new THREE.Matrix4().fromArray(node.matrix)
    : new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), scale));
  if (node.mesh !== undefined) for (const p of gltf.meshes[node.mesh].primitives)
    for (const t of triangles(p)) parts.get(axis)!.push(t.map(v => v.applyMatrix4(m)) as Tri);
  for (const child of node.children ?? []) walk(child, m, axis);
}
for (const root of gltf.scenes[gltf.scene ?? 0].nodes) walk(root, new THREE.Matrix4().makeRotationY(ROBOT_MODEL_YAW), "Base");

/** Even directions over the sphere: the outermost point each way is all a hull needs. */
const ways = (n: number) => Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)); });
const FINE = ways(160), COARSE = ways(48);
const outermost = (tris: Tri[], dirs: THREE.Vector3[]) => {
  const keep = new Set<THREE.Vector3>();
  for (const d of dirs) { let best = -Infinity, pick = tris[0]![0]; for (const t of tris) for (const v of t) { const k = v.dot(d); if (k > best) { best = k; pick = v; } } keep.add(pick); }
  return [...keep];
};
function volume(tris: Tri[]): number {
  if (!tris.length) return 0;
  const points = outermost(tris, FINE); if (points.length < 4) return 0;
  let sum = 0;
  for (const f of new ConvexHull().setFromPoints(points).faces) { const a = f.edge.head().point, b = f.edge.next.head().point, c = f.edge.next.next.head().point; sum += a.dot(b.clone().cross(c)) / 6; }
  return Math.abs(sum);
}
/** The part of the triangles below (side -1) or above (side 1) `at` along an axis. */
function clip(tris: Tri[], axis: "x" | "y" | "z", at: number, side: number): Tri[] {
  return tris.flatMap(t => {
    const d = t.map(v => (v[axis] - at) * side); if (d.every(x => x >= 0)) return [t]; if (d.every(x => x <= 0)) return [];
    const poly: THREE.Vector3[] = [];
    t.forEach((v, i) => { const j = (i + 1) % 3, w = t[j]!, a = d[i]!, b = d[j]!; if (a >= 0) poly.push(v); if (a * b < 0) poly.push(v.clone().lerp(w, a / (a - b))); });
    return poly.slice(2).map((v, i) => [poly[0]!, poly[i + 1]!, v] as Tri);
  });
}
function pieces(tris: Tri[]): Tri[][] {
  const whole = volume(tris), box = new THREE.Box3().setFromPoints(tris.flat()), size = box.getSize(new THREE.Vector3());
  let best: [Tri[], Tri[]] | undefined, least = whole * (1 - WORTH);
  for (const axis of ["x", "y", "z"] as const) if (size[axis] > SMALLEST * 2) for (const u of [.3, .5, .7]) {
    const at = box.min[axis] + size[axis] * u, halves = [clip(tris, axis, at, -1), clip(tris, axis, at, 1)] as [Tri[], Tri[]], v = volume(halves[0]) + volume(halves[1]);
    if (v < least) { least = v; best = halves; }
  }
  return best ? best.filter(h => h.length).flatMap(pieces) : [tris];
}
const shape: Record<string, number[][]> = {};
for (const [axis, tris] of parts) {
  const cut = pieces(tris).filter(p => volume(p) > 2e-6);
  shape[axis] = cut.map(p => outermost(p, COARSE).flatMap(v => [v.x, v.y, v.z].map(n => Math.round(n * 1000))));
  const box = new THREE.Box3().setFromPoints(tris.flat());
  console.log(axis, tris.length, "triangles,", cut.length, "pieces", box.min.toArray().map(v => v.toFixed(2)).join(" "), "to", box.max.toArray().map(v => v.toFixed(2)).join(" "));
}
writeFileSync(new URL("../src/lib/robot-shape.json", import.meta.url), JSON.stringify(shape));
