import { useMemo } from "react";
import * as THREE from "three";
import { CABLE_WALL as HALL, LEADS, SOCKET_Y, cableCurve } from "@/lib/supply-cables";

const rubber = new THREE.MeshStandardMaterial({ color: "#17181a", roughness: .62 });
const plate = new THREE.MeshStandardMaterial({ color: "#d9d8d2", roughness: .45 });
const recess = new THREE.MeshStandardMaterial({ color: "#2a2c2f", roughness: .7 });
/**
 * The robot's power and signal leads. The model's own cables stop at the slab; here they carry on
 * across the floor in loose curves, climb the front wall and end in two plugged sockets.
 */
export default function SupplyCables() {
  const tubes = useMemo(() => LEADS.map(lead => new THREE.TubeGeometry(cableCurve(lead), 260, lead.r, 12)), []);
  return (
    <group>
      {LEADS.map(({ foot, r, socket }, i) => (
        <group key={socket}>
          <mesh geometry={tubes[i]!} material={rubber} castShadow receiveShadow />
          {/* Angled coupling where the robot's cable joins the floor lead. */}
          <mesh position={[foot[0], .02, foot[2]]} material={rubber} castShadow><cylinderGeometry args={[r * 1.45, r * 1.7, .04, 20]} /></mesh>
          <mesh position={[foot[0], r * 1.35, foot[2] + .025]} rotation-x={Math.PI / 2} material={rubber} castShadow><cylinderGeometry args={[r * 1.35, r * 1.35, .05, 20]} /></mesh>
          {/* Wall socket and the plug in it. */}
          <group position={[socket, SOCKET_Y, HALL]}>
            <mesh position={[0, 0, -.012]} material={plate} castShadow receiveShadow><boxGeometry args={[.1, .1, .024]} /></mesh>
            <mesh position={[0, 0, -.0245]} rotation-x={Math.PI / 2} material={recess}><cylinderGeometry args={[.034, .034, .003, 32]} /></mesh>
            <mesh position={[0, 0, -.045]} rotation-x={Math.PI / 2} material={rubber} castShadow><cylinderGeometry args={[.021, .026, .045, 24]} /></mesh>
            <mesh position={[0, -.028, -.058]} material={rubber} castShadow><cylinderGeometry args={[.016, r * 1.15, .06, 20]} /></mesh>
          </group>
        </group>
      ))}
    </group>
  );
}
