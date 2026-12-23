import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { addLingotUVs, lingotGeometry } from "@/lib/lingot-geometry";
import { GOLD_STOCK, PALLET_H, type Stock } from "@/lib/gold-stock";

const timber = new THREE.MeshStandardMaterial({ color: "#a98a5e", roughness: .9 });

/** Plain softwood pallet: deck boards on three runners. */
function Pallet({ w, d }: { w: number; d: number }) {
  const boards = Math.round(d / .13);
  return (
    <group>
      {[-1, 0, 1].map(i => <mesh key={i} position={[i * (w / 2 - .05), .046, 0]} material={timber} castShadow receiveShadow><boxGeometry args={[.09, .092, d]} /></mesh>)}
      {Array.from({ length: boards }, (_, i) => (
        <mesh key={i} position={[0, PALLET_H - .014, -d / 2 + .05 + i * (d - .1) / (boards - 1)]} material={timber} castShadow receiveShadow><boxGeometry args={[w, .028, .096]} /></mesh>
      ))}
    </group>
  );
}

function Lot({ stock, geometry, material }: { stock: Stock; geometry: THREE.BufferGeometry; material: THREE.Material }) {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geometry, material, stock.bars.length), pose = new THREE.Object3D();
    stock.bars.forEach((b, i) => { pose.position.set(...b.p); pose.quaternion.set(b.q.x, b.q.y, b.q.z, b.q.w); pose.updateMatrix(); m.setMatrixAt(i, pose.matrix); });
    m.castShadow = m.receiveShadow = true;
    // Each lot is skipped as a whole when it is behind the viewer.
    m.computeBoundingSphere();
    return m;
  }, [stock, geometry, material]);
  useEffect(() => () => { mesh.dispose(); }, [mesh]);
  return (
    <group position={[stock.at[0], 0, stock.at[1]]} rotation-y={stock.yaw}>
      <primitive object={mesh} />
      {stock.pallet ? <Pallet {...stock.pallet} /> : null}
    </group>
  );
}

/** The hall's idle gold, drawn with a lighter bar than the ones the robot handles. */
export default function GoldStock({ material }: { material: THREE.Material }) {
  const geometry = useMemo(() => addLingotUVs(lingotGeometry(.0032, 1)), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group>{GOLD_STOCK.map((stock, i) => <Lot key={i} stock={stock} geometry={geometry} material={material} />)}</group>;
}
