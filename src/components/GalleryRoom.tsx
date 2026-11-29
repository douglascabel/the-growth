import { useMemo } from "react";
import * as THREE from "three";
import { concreteMaps, plasterMaps } from "@/lib/procedural-textures";

/** Hall half-width and wall height in metres; the gable ridge rises to RIDGE. */
export const HALL = 7, WALL_H = 5.6, RIDGE = 8.3, WALL_T = .3;
/** Arched window: width, sill height and overall height to the crown. */
const WIN = { w: 1.7, sill: .5, h: 3.4 };
const WINDOW_CENTRES = [-4.8, -1.6, 1.6, 4.8];

function archPath(shape: THREE.Shape | THREE.Path, cx: number, w: number, y0: number, h: number) {
  const r = w / 2;
  shape.moveTo(cx - r, y0);
  shape.lineTo(cx + r, y0);
  shape.lineTo(cx + r, y0 + h - r);
  shape.absarc(cx, y0 + h - r, r, 0, Math.PI, false);
  shape.lineTo(cx - r, y0);
}

/** A wall with arched openings, extruded through its thickness; UVs run in metres. */
function wallGeometry(length: number, centres: number[]) {
  const s = new THREE.Shape();
  s.moveTo(-length / 2, 0); s.lineTo(length / 2, 0); s.lineTo(length / 2, WALL_H); s.lineTo(-length / 2, WALL_H); s.lineTo(-length / 2, 0);
  for (const c of centres) { const hole = new THREE.Path(); archPath(hole, c, WIN.w, WIN.sill, WIN.h); s.holes.push(hole); }
  const g = new THREE.ExtrudeGeometry(s, { depth: WALL_T, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -WALL_T / 2);
  return g;
}

function gableGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-HALL - WALL_T, WALL_H); s.lineTo(HALL + WALL_T, WALL_H); s.lineTo(0, RIDGE + .12); s.lineTo(-HALL - WALL_T, WALL_H);
  const g = new THREE.ExtrudeGeometry(s, { depth: WALL_T, bevelEnabled: false });
  g.translate(0, 0, -WALL_T / 2);
  return g;
}

const steel = new THREE.MeshStandardMaterial({ color: "#23272a", metalness: .7, roughness: .42 });
/** Thin float glass: almost clear, with a faint green edge tint and sharp reflections. */
const glass = new THREE.MeshPhysicalMaterial({
  color: "#e9f2ee", metalness: 0, roughness: .04, transparent: true, opacity: .12,
  envMapIntensity: 1.4, specularIntensity: 1, ior: 1.52, side: THREE.DoubleSide, depthWrite: false,
});

/** Steel-framed arched window: outer frame, two mullions, transoms and the glazing. */
function ArchedWindow({ x }: { x: number }) {
  const r = WIN.w / 2, spring = WIN.sill + WIN.h - r;
  const parts = useMemo(() => {
    const bars: { p: [number, number, number]; s: [number, number, number] }[] = [];
    const bar = .045;
    for (const mx of [-WIN.w / 6, WIN.w / 6]) {
      const top = spring + Math.sqrt(r * r - mx * mx);
      bars.push({ p: [mx, (WIN.sill + top) / 2, 0], s: [bar, top - WIN.sill, bar] });
    }
    for (const y of [WIN.sill + .9, WIN.sill + 1.8, spring]) bars.push({ p: [0, y, 0], s: [WIN.w, bar, bar] });
    for (const side of [-1, 1]) bars.push({ p: [side * (r - .03), WIN.sill + (spring - WIN.sill) / 2, 0], s: [.06, spring - WIN.sill, .08] });
    bars.push({ p: [0, WIN.sill + .03, 0], s: [WIN.w, .06, .08] });
    const pane = new THREE.Shape(); archPath(pane, 0, WIN.w, WIN.sill, WIN.h);
    return { bars, pane: new THREE.ShapeGeometry(pane, 32), ring: new THREE.TorusGeometry(r - .03, .03, 8, 40, Math.PI) };
  }, [r, spring]);
  return (
    <group position={[x, 0, 0]}>
      {parts.bars.map((b, i) => <mesh key={i} position={b.p} material={steel} castShadow><boxGeometry args={b.s} /></mesh>)}
      <mesh geometry={parts.ring} position={[0, spring, 0]} material={steel} castShadow />
      <mesh geometry={parts.pane} material={glass} renderOrder={2} />
      {/* Stone sill on the street side. */}
      <mesh position={[0, WIN.sill - .04, -WALL_T / 2 - .03]} receiveShadow castShadow>
        <boxGeometry args={[WIN.w + .2, .08, .14]} />
        <meshStandardMaterial color="#d9d3c6" roughness={.8} />
      </mesh>
    </group>
  );
}

/** One wall run with its windows, placed so local -z faces the street. */
function Wall({ position, rotation, wall, plaster }: { position: [number, number, number]; rotation: number; wall: THREE.BufferGeometry; plaster: THREE.Material }) {
  return (
    <group position={position} rotation-y={rotation}>
      <mesh geometry={wall} material={plaster} castShadow receiveShadow />
      {WINDOW_CENTRES.map(x => <ArchedWindow key={x} x={x} />)}
    </group>
  );
}

function Beam({ a, b, size = .09 }: { a: [number, number, number]; b: [number, number, number]; size?: number }) {
  const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
  return (
    <mesh position={new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(.5)} quaternion={q} material={steel} castShadow>
      <boxGeometry args={[size, v.length(), size]} />
    </mesh>
  );
}

/**
 * A 14 m square exhibition hall in a Paris courtyard building: polished concrete slab,
 * plastered walls with arched steel windows on every side, and a pitched timber roof on
 * steel trusses with a long skylight down each slope.
 */
export default function GalleryRoom() {
  const floor = useMemo(() => concreteMaps(1536, 2), []);
  const walls = useMemo(() => {
    const plaster = plasterMaps(512, .35);
    const material = new THREE.MeshStandardMaterial({ ...plaster, color: "#f2f0ea", roughness: 1 });
    return { material, long: wallGeometry(2 * HALL + 2 * WALL_T, WINDOW_CENTRES), gable: gableGeometry() };
  }, []);
  const timber = useMemo(() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#8d8371"; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) { g.fillStyle = `rgba(45,37,23,${.03 + Math.random() * .12})`; g.fillRect(0, y, 256, 1); }
    for (let x = 0; x < 256; x += 32) { g.fillStyle = "#5f584c"; g.fillRect(x, 0, 2, 256); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 4);
    return new THREE.MeshStandardMaterial({ map: t, roughness: .85, side: THREE.DoubleSide });
  }, []);
  const slope = Math.atan2(RIDGE - WALL_H, HALL), run = Math.hypot(RIDGE - WALL_H, HALL + .4);
  // Roof boards either side of a skylight strip, measured down the slope from the ridge.
  const roofStrips: [number, number, boolean][] = [[0, 1.6, false], [1.6, 3.8, true], [3.8, run, false]];
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[2 * HALL, 2 * HALL]} />
        <meshStandardMaterial {...floor} color="#cfccc5" envMapIntensity={.35} />
      </mesh>
      {/* Skirting shadow line where the slab meets the walls. */}
      <Wall position={[-HALL - WALL_T / 2, 0, 0]} rotation={Math.PI / 2} wall={walls.long} plaster={walls.material} />
      <Wall position={[HALL + WALL_T / 2, 0, 0]} rotation={-Math.PI / 2} wall={walls.long} plaster={walls.material} />
      <Wall position={[0, 0, -HALL - WALL_T / 2]} rotation={0} wall={walls.long} plaster={walls.material} />
      <Wall position={[0, 0, HALL + WALL_T / 2]} rotation={Math.PI} wall={walls.long} plaster={walls.material} />
      {[-1, 1].map(side => (
        <mesh key={side} geometry={walls.gable} material={walls.material} position={[0, 0, side * (HALL + WALL_T / 2)]} castShadow receiveShadow />
      ))}
      {[-1, 1].map(side => (
        <group key={side} position={[0, RIDGE, 0]} rotation-z={side * -slope}>
          {roofStrips.map(([a, b, sky]) => (
            <mesh key={a} position={[side * (a + b) / 2, .06, 0]} material={sky ? glass : timber} castShadow={!sky} receiveShadow>
              <boxGeometry args={[b - a, sky ? .02 : .12, 2 * HALL + 2 * WALL_T]} />
            </mesh>
          ))}
          {/* Skylight glazing bars. */}
          {Array.from({ length: 15 }, (_, i) => (
            <mesh key={i} position={[side * 2.7, .06, -HALL + i * HALL / 7]} material={steel} castShadow>
              <boxGeometry args={[2.2, .05, .05]} />
            </mesh>
          ))}
        </group>
      ))}
      {[-5, -2, 1, 4].map(z => (
        <group key={z}>
          <Beam a={[-HALL, WALL_H - .2, z]} b={[0, RIDGE - .2, z]} />
          <Beam a={[0, RIDGE - .2, z]} b={[HALL, WALL_H - .2, z]} />
          <Beam a={[-HALL, WALL_H - .2, z]} b={[HALL, WALL_H - .2, z]} size={.07} />
          <Beam a={[0, WALL_H - .2, z]} b={[0, RIDGE - .2, z]} size={.06} />
          {[-1, 1].map(side => [1.75, 3.5, 5.25].map(x => (
            <Beam key={`${side}-${x}`} a={[side * x, WALL_H - .2, z]} b={[side * x, WALL_H - .2 + (HALL - x) * (RIDGE - WALL_H) / HALL, z]} size={.04} />
          )))}
        </group>
      ))}
    </group>
  );
}
