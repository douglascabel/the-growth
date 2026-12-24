import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { lightLingotGeometry } from "@/lib/lingot-geometry";
import { GOLD_STOCK } from "@/lib/gold-stock";

/** The hall is cut into this many wedges, each skipped whole when it is behind the viewer. */
const WEDGES = 8;

/** The hall's idle gold, heaped and strewn round the walls. Still, so placed once. */
export default function GoldStock({ material }: { material: THREE.Material }) {
  const meshes = useMemo(() => {
    const geometry = lightLingotGeometry(), pose = new THREE.Object3D();
    const wedges = Array.from({ length: WEDGES }, () => [] as typeof GOLD_STOCK);
    for (const bar of GOLD_STOCK) wedges[Math.floor((Math.atan2(bar.p[2], bar.p[0]) / (2 * Math.PI) + 1) * WEDGES) % WEDGES]!.push(bar);
    return wedges.filter(bars => bars.length).map(bars => {
      const mesh = new THREE.InstancedMesh(geometry, material, bars.length);
      bars.forEach((b, i) => { pose.position.set(...b.p); pose.quaternion.set(b.q.x, b.q.y, b.q.z, b.q.w); pose.updateMatrix(); mesh.setMatrixAt(i, pose.matrix); });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      return mesh;
    });
  }, [material]);
  useEffect(() => () => { meshes.forEach(mesh => { mesh.geometry.dispose(); mesh.dispose(); }); }, [meshes]);
  return <group>{meshes.map((mesh, i) => <primitive key={i} object={mesh} />)}</group>;
}
