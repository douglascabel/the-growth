import { useMemo } from "react";
import * as THREE from "three";
import { HALL } from "./GalleryRoom";

type P = [number, number, number];
const rubber = new THREE.MeshStandardMaterial({ color: "#17181a", roughness: .62 });
const plate = new THREE.MeshStandardMaterial({ color: "#d9d8d2", roughness: .45 });
const recess = new THREE.MeshStandardMaterial({ color: "#2a2c2f", roughness: .7 });
/** Where the two cables modelled on the robot's back meet the floor, and their radius. */
const LEADS: { foot: P; r: number; via: [number, number][]; socket: number }[] = [
  { foot: [.0796, 0, .3478], r: .0115, via: [[.1, .62], [.02, 1.25], [-.17, 2.2], [-.05, 3.4], [.13, 4.6], [.06, 5.8]], socket: .1 },
  { foot: [.0264, 0, .4129], r: .0098, via: [[.0, .75], [-.12, 1.35], [-.2, 2.05], [-.22, 3.2], [-.02, 4.5], [-.16, 5.7]], socket: -.1 },
];
/** Height of the sockets, on the pier between the front wall's two middle bays. */
const SOCKET_Y = .32;

/**
 * The robot's power and signal leads. The model's own cables stop at the slab; here they carry on
 * across the floor in loose curves, climb the front wall and end in two plugged sockets.
 */
export default function SupplyCables() {
  const tubes = useMemo(() => LEADS.map(({ foot, r, via, socket }) => {
    const wall = HALL - r - .004;
    const path = [
      new THREE.Vector3(foot[0], r + .004, foot[2]),
      ...via.map(([x, z]) => new THREE.Vector3(x, r, z)),
      new THREE.Vector3(socket, r, HALL - .35), new THREE.Vector3(socket, r + .012, HALL - .09), new THREE.Vector3(socket, .1, wall), new THREE.Vector3(socket, SOCKET_Y - .1, wall - .012), new THREE.Vector3(socket, SOCKET_Y - .055, HALL - .06),
    ];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, false, "centripetal"), 260, r, 12);
  }), []);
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
