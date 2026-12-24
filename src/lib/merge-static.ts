import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Same look, same key: plain materials are compared by value, textured or patched ones by identity. */
function look(m: THREE.Material): string {
  const s = m as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial || s.map || s.normalMap || s.roughnessMap || s.emissiveMap || s.vertexColors || Object.hasOwn(m, "onBeforeCompile")) return m.uuid;
  return [s.color.getHex(), s.roughness, s.metalness, s.emissive.getHex(), s.emissiveIntensity, s.side, s.toneMapped, s.polygonOffset].join();
}
/** Too big to gain from merging, and better skipped whole when out of view. */
const LARGE = 30_000;

/**
 * Draws many small still meshes as few: everything under `root` that shares a look becomes one mesh.
 * Parts below a `moving` node are merged within that node, so rigs keep working. The originals stay
 * in place, out of every camera's layers. Returns a function that puts things back.
 */
export function mergeStatic(root: THREE.Object3D, moving: (o: THREE.Object3D) => boolean = () => false): () => void {
  root.updateWorldMatrix(true, true);
  const groups = new Map<string, { owner: THREE.Object3D; meshes: THREE.Mesh[] }>();
  const visit = (o: THREE.Object3D, owner: THREE.Object3D) => {
    if (!o.visible) return;
    if (o !== root && moving(o)) owner = o;
    const mesh = o as THREE.Mesh, material = mesh.material;
    if (mesh.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(material) && !material.transparent && mesh.geometry.getAttribute("position").count < LARGE) {
      const key = [owner.uuid, look(material), mesh.castShadow, mesh.receiveShadow, mesh.renderOrder].join("|"), group = groups.get(key);
      if (group) group.meshes.push(mesh); else groups.set(key, { owner, meshes: [mesh] });
    }
    for (const child of o.children) visit(child, owner);
  };
  visit(root, root);
  const undo: (() => void)[] = [];
  for (const { owner, meshes } of groups.values()) {
    if (meshes.length < 2) continue;
    const back = owner.matrixWorld.clone().invert(), first = meshes[0]!, material = first.material as THREE.MeshStandardMaterial;
    const textured = Object.values(material).some(v => v instanceof THREE.Texture);
    const parts = meshes.map(mesh => {
      const g = new THREE.BufferGeometry(), from = mesh.geometry, count = from.getAttribute("position").count, place = back.clone().multiply(mesh.matrixWorld);
      for (const name of ["position", "normal", ...(textured ? ["uv"] : []), ...(material.vertexColors ? ["color"] : [])]) {
        const a = from.getAttribute(name), size = name === "uv" ? 2 : 3, data = new Float32Array(count * size);
        if (a) for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) data[i * size + k] = a.getComponent(i, k);
        else if (name === "color") data.fill(1); // unpainted is white, not black
        g.setAttribute(name, new THREE.BufferAttribute(data, size));
      }
      const index = from.index ? Uint32Array.from(from.index.array) : Uint32Array.from({ length: count }, (_, i) => i);
      // A mirrored part keeps facing outwards only if its triangles are wound the other way.
      if (place.determinant() < 0) for (let i = 0; i < index.length; i += 3) { const t = index[i]!; index[i] = index[i + 1]!; index[i + 1] = t; }
      g.setIndex(new THREE.BufferAttribute(index, 1));
      return g.applyMatrix4(place);
    });
    const geometry = mergeGeometries(parts);
    parts.forEach(g => g.dispose());
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, material);
    merged.castShadow = first.castShadow; merged.receiveShadow = first.receiveShadow; merged.renderOrder = first.renderOrder;
    owner.add(merged);
    const masks = meshes.map(mesh => mesh.layers.mask);
    meshes.forEach(mesh => mesh.layers.disableAll());
    undo.push(() => { owner.remove(merged); geometry.dispose(); meshes.forEach((mesh, i) => { mesh.layers.mask = masks[i]!; }); });
  }
  return () => undo.forEach(f => f());
}
