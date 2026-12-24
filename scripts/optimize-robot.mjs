/**
 * Makes the light robot the site loads from the authored KUKA model: bolts and brushed parts
 * thinned to what a screen can show, duplicate textures merged and halved, annotations dropped.
 * Node names and pivots are untouched: the rig depends on them.
 * Needs, outside the project's own dependencies:
 *   npm i --no-save @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions draco3dgltf meshoptimizer sharp
 * Usage: node scripts/optimize-robot.mjs [source.glb] [output.glb]
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, draco, prune, textureCompress, weld } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const [source = "public/models/kuka-kr16-r2010.glb", output = "src/assets/kuka-kr16-r2010.light.glb"] = process.argv.slice(2);
/** Largest shift of a surface, in metres: half a millimetre on an arm seen from over a metre away. */
const ERROR = 0.0005;
const ANNOTATIONS = new Set(["Clamp.lever", "A6-Lever", "TXT-A1", "TXTA2", "TXTA3", "TXTA4", "TXTA5", "TXTA6"]);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(), "draco3d.encoder": await draco3d.createEncoderModule(),
});
const doc = await io.read(source), root = doc.getRoot();
for (const node of root.listNodes()) if (ANNOTATIONS.has(node.getName())) node.dispose();
await MeshoptSimplifier.ready;
await doc.transform(dedup(), prune({ keepLeaves: true }), weld());
const count = () => root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
const before = count();
for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const position = primitive.getAttribute("POSITION"), normal = primitive.getAttribute("NORMAL"), indices = primitive.getIndices();
  const positions = new Float32Array(position.getArray()), index = new Uint32Array(indices.getArray());
  const error = ERROR / MeshoptSimplifier.getScale(positions, 3);
  // Normals weigh in, so bolt heads keep crisp edges and castings stay smooth.
  const [light] = MeshoptSimplifier.simplifyWithAttributes(index, positions, 3, new Float32Array(normal.getArray()), 3, [.4, .4, .4], null, 0, error, []);
  primitive.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(light)).setBuffer(root.listBuffers()[0]));
}
await doc.transform(
  prune({ keepLeaves: true }), weld(),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 82 }),
  prune({ keepLeaves: true }), dedup(), draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
);
await io.write(output, doc);
console.log(`triangles ${before} -> ${count()}, textures ${root.listTextures().length}`);
