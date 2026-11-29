import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { asphaltMaps, haussmannFacade, pavementMaps } from "@/lib/procedural-textures";
import { HALL, WALL_T } from "./GalleryRoom";

/** Street layout in metres from the hall's centre. */
const PAVEMENT = 6, CARRIAGEWAY = 11;
const COURT = 9, NEAR_KERB = HALL + WALL_T + PAVEMENT, FAR_KERB = NEAR_KERB + CARRIAGEWAY, FACADE = FAR_KERB + PAVEMENT;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const zinc = new THREE.MeshStandardMaterial({ color: "#7a8086", metalness: .55, roughness: .45 });
const chimneyMat = new THREE.MeshStandardMaterial({ color: "#c9b59a", roughness: .9 });
const potMat = new THREE.MeshStandardMaterial({ color: "#a0583a", roughness: .8 });

/** Mansard roof: steep zinc lower slope, shallow upper slope, as a prism along the facade. */
function mansardGeometry(width: number, depth: number, height: number) {
  const s = new THREE.Shape(), inset = height * .38;
  s.moveTo(0, 0); s.lineTo(depth, 0); s.lineTo(depth - inset, height * .8); s.lineTo(depth / 2, height); s.lineTo(inset, height * .8); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); g.translate(width / 2, 0, 0);
  return g;
}

/**
 * One Haussmann building: limestone facade with shopfronts and balconies, a cornice, a
 * zinc mansard with dormers, and chimney stacks. Local +z faces the street.
 */
function Building({ width, floors, seed, depth = 12 }: { width: number; floors: number; seed: number; depth?: number }) {
  const data = useMemo(() => {
    const bays = Math.max(2, Math.round(width / 2.6));
    const facade = haussmannFacade(bays, floors, seed);
    const height = 4.2 + floors * 3.15, roofH = 3.4;
    const front = new THREE.MeshStandardMaterial({ map: facade.texture, roughness: .88 });
    const rand = seeded(seed * 7 + 3);
    const dormers = Array.from({ length: bays }, (_, i) => -width / 2 + (i + .5) * width / bays);
    const chimneys = Array.from({ length: 2 + Math.floor(rand() * 3) }, () => [(rand() - .5) * width * .8, rand() * depth * .6 + depth * .2] as const);
    return { front, height, roofH, mansard: mansardGeometry(width, depth, roofH), dormers, chimneys, tint: facade.texture };
  }, [width, floors, seed, depth]);
  return (
    <group>
      <mesh position={[0, data.height / 2, -depth / 2]} material={data.front} receiveShadow>
        <boxGeometry args={[width, data.height, depth]} />
      </mesh>
      {/* Cornice. */}
      <mesh position={[0, data.height + .12, .05]}>
        <boxGeometry args={[width, .3, .55]} />
        <meshStandardMaterial color="#e3d8c2" roughness={.8} />
      </mesh>
      <mesh geometry={data.mansard} material={zinc} position={[0, data.height + .25, -depth]} />
      {data.dormers.map(x => (
        <group key={x} position={[x, data.height + 1, -.7]}>
          <mesh position={[0, .55, 0]}><boxGeometry args={[1, 1.4, .7]} /><meshStandardMaterial color="#e6dcc8" roughness={.85} /></mesh>
          <mesh position={[0, .45, .36]}><planeGeometry args={[.6, .95]} /><meshStandardMaterial color="#2a3238" roughness={.15} metalness={.4} /></mesh>
          <mesh position={[0, 1.35, 0]} rotation-x={Math.PI / 2} rotation-z={Math.PI / 4}><boxGeometry args={[.8, .8, .08]} /><meshStandardMaterial color="#6f757b" metalness={.5} roughness={.5} /></mesh>
        </group>
      ))}
      {data.chimneys.map(([x, z], i) => (
        <group key={i} position={[x, data.height + data.roofH, -z]}>
          <mesh material={chimneyMat}><boxGeometry args={[1.4, 1.6, .55]} /></mesh>
          {[-.45, -.15, .15, .45].map(px => <mesh key={px} material={potMat} position={[px, .95, 0]}><cylinderGeometry args={[.08, .1, .35, 8]} /></mesh>)}
        </group>
      ))}
    </group>
  );
}

/** A row of buildings of varied widths and heights along one street, facing +z locally. */
function Terrace({ length, seed }: { length: number; seed: number }) {
  const lots = useMemo(() => {
    const rand = seeded(seed), out: { x: number; width: number; floors: number; seed: number }[] = [];
    let x = -length / 2;
    while (x < length / 2 - 4) {
      const width = Math.min(length / 2 - x, 11 + rand() * 7);
      out.push({ x: x + width / 2, width, floors: 5 + (rand() > .55 ? 1 : 0), seed: Math.floor(rand() * 1e6) });
      x += width;
    }
    return out;
  }, [length, seed]);
  return <group>{lots.map(l => <group key={l.seed} position={[l.x, 0, 0]}><Building width={l.width - .05} floors={l.floors} seed={l.seed} /></group>)}</group>;
}

/** Lobed plane-tree leaves scattered on a transparent card, for alpha-tested foliage. */
function leafTexture() {
  const rand = seeded(5), c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 90; i++) {
    const x = 40 + rand() * 432, y = 40 + rand() * 432, r = 16 + rand() * 22, a = rand() * Math.PI * 2;
    const tone = rand(), green = `rgb(${70 + tone * 50},${100 + tone * 55},${35 + tone * 30})`;
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = green;
    g.beginPath();
    // Five pointed lobes, as on a London plane leaf.
    for (let k = 0; k <= 10; k++) {
      const t = k / 10 * Math.PI * 2, rr = k % 2 ? r * .55 : r;
      g.lineTo(Math.cos(t) * rr, Math.sin(t) * rr * .9);
    }
    g.closePath(); g.fill();
    g.strokeStyle = "rgba(40,60,20,.5)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, r * 1.3); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Plane-tree bark: grey-olive with the cream patches where the bark flakes off. */
function barkTexture() {
  const rand = seeded(9), c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8a8670"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const tone = rand();
    g.fillStyle = tone > .6 ? `rgba(222,214,182,${.6 + rand() * .3})` : tone > .3 ? `rgba(120,124,96,.7)` : `rgba(96,90,72,.7)`;
    g.beginPath(); g.ellipse(rand() * 256, rand() * 256, 8 + rand() * 26, 6 + rand() * 18, rand() * Math.PI, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

/**
 * London plane: a mottled trunk forking into tapered limbs, and a crown of leaf cards
 * clustered at the limb ends. Card normals point out of the crown so it shades as a volume.
 */
function useTreeGeometry() {
  return useMemo(() => {
    const rand = seeded(91), wood: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(.17, .28, 4.2, 12, 1);
    trunk.translate(0, 2.1, 0);
    wood.push(trunk);
    const crown = new THREE.Vector3(0, 7, 0), tips: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + rand() * .5, lean = .45 + rand() * .35, len = 2.4 + rand() * 1.4;
      const dir = new THREE.Vector3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const start = new THREE.Vector3(0, 3.9 + rand() * .4, 0), end = start.clone().addScaledVector(dir, len);
      const limb = new THREE.CylinderGeometry(.05, .12, len, 7, 1);
      limb.translate(0, len / 2, 0);
      limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      limb.translate(start.x, start.y, start.z);
      wood.push(limb);
      tips.push(end);
    }
    for (const tip of tips) for (let k = 0; k < 26; k++) {
      const size = .8 + rand() * .7, card = new THREE.PlaneGeometry(size, size);
      card.rotateX(rand() * Math.PI); card.rotateY(rand() * Math.PI * 2); card.rotateZ(rand() * Math.PI);
      const offset = new THREE.Vector3(rand() - .5, rand() - .35, rand() - .5).multiplyScalar(2.6);
      card.translate(tip.x + offset.x, tip.y + offset.y, tip.z + offset.z);
      const p = card.getAttribute("position"), n = card.getAttribute("normal");
      for (let v = 0; v < p.count; v++) {
        const out = new THREE.Vector3().fromBufferAttribute(p, v).sub(crown).multiply(new THREE.Vector3(1, 1.4, 1)).normalize();
        n.setXYZ(v, out.x, out.y, out.z);
      }
      cards.push(card);
    }
    return { wood: mergeGeometries(wood), leaves: mergeGeometries(cards) };
  }, []);
}

function Trees({ positions }: { positions: [number, number, number][] }) {
  const { wood, leaves } = useTreeGeometry();
  const materials = useMemo(() => ({
    leaves: new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: .45, side: THREE.DoubleSide, roughness: .85, color: "#d8e6c0" }),
    bark: new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: .95 }),
  }), []);
  const matrices = useMemo(() => {
    const rand = seeded(17), m = new THREE.Object3D();
    return positions.map(p => { m.position.set(...p); m.rotation.set(0, rand() * Math.PI * 2, 0); m.scale.setScalar(.85 + rand() * .3); m.updateMatrix(); return m.matrix.clone(); });
  }, [positions]);
  const set = (mesh: THREE.InstancedMesh | null) => { if (mesh) { matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); } };
  return (
    <group>
      <instancedMesh ref={set} args={[leaves, materials.leaves, positions.length]} />
      <instancedMesh ref={set} args={[wood, materials.bark, positions.length]} castShadow />
    </group>
  );
}

/** Paris street lantern on a dark green cast-iron post. */
function Lamp({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 2, 0]}><cylinderGeometry args={[.06, .11, 4, 8]} /><meshStandardMaterial color="#1f2b24" metalness={.6} roughness={.5} /></mesh>
      <mesh position={[0, 4.25, 0]}><cylinderGeometry args={[.22, .12, .5, 6]} /><meshStandardMaterial color="#efe9d6" emissive="#ffe8b0" emissiveIntensity={.2} roughness={.3} /></mesh>
      <mesh position={[0, 4.55, 0]}><coneGeometry args={[.26, .22, 6]} /><meshStandardMaterial color="#1f2b24" metalness={.6} roughness={.5} /></mesh>
    </group>
  );
}

/** Side profile of a small hatchback, nose at +x, wheel arches cut out of the sill. */
function carGeometries() {
  const body = new THREE.Shape();
  body.moveTo(-2, .3); body.lineTo(-2.05, .62); body.quadraticCurveTo(-2.05, .95, -1.75, .98);
  body.lineTo(1.2, .98); body.quadraticCurveTo(1.95, .9, 2.02, .7); body.lineTo(2.05, .38); body.quadraticCurveTo(2.03, .3, 1.9, .3);
  body.lineTo(1.65, .3); body.absarc(1.3, .3, .36, 0, Math.PI, false);
  body.lineTo(-.95, .3); body.absarc(-1.3, .3, .36, 0, Math.PI, false); body.lineTo(-2, .3);
  const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: 1.62, bevelEnabled: true, bevelSize: .07, bevelThickness: .08, bevelSegments: 4, curveSegments: 16 });
  bodyGeo.translate(0, 0, -.81);
  const cabin = new THREE.Shape();
  cabin.moveTo(-1.8, .96); cabin.lineTo(-1.62, 1.38); cabin.quadraticCurveTo(-1.5, 1.45, -1.3, 1.45);
  cabin.lineTo(.15, 1.45); cabin.quadraticCurveTo(.35, 1.44, .5, 1.35); cabin.lineTo(1.15, .96); cabin.lineTo(-1.8, .96);
  const cabinGeo = new THREE.ExtrudeGeometry(cabin, { depth: 1.4, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 3, curveSegments: 12 });
  cabinGeo.translate(0, 0, -.7);
  const tyre = new THREE.TorusGeometry(.24, .09, 12, 28);
  const rim = new THREE.CylinderGeometry(.2, .2, .2, 20); rim.rotateX(Math.PI / 2);
  return { bodyGeo, cabinGeo, tyre, rim };
}
const carParts = { geo: null as ReturnType<typeof carGeometries> | null };
const tyreMat = new THREE.MeshStandardMaterial({ color: "#161616", roughness: .9 });
const rimMat = new THREE.MeshStandardMaterial({ color: "#b8b8b4", metalness: 1, roughness: .3 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: "#20272c", metalness: .2, roughness: .05, clearcoat: 1, envMapIntensity: 1.5 });

/** Parked hatchback: rounded painted body with a dark glasshouse, tyres on alloy rims, lamps. */
function Car({ position, rotation, color }: { position: [number, number, number]; rotation: number; color: string }) {
  const geo = carParts.geo ??= carGeometries();
  const paint = useMemo(() => new THREE.MeshPhysicalMaterial({ color, metalness: .5, roughness: .35, clearcoat: 1, clearcoatRoughness: .08 }), [color]);
  return (
    <group position={position} rotation-y={rotation}>
      <mesh geometry={geo.bodyGeo} material={paint} castShadow />
      <mesh geometry={geo.cabinGeo} material={glassMat} castShadow />
      {[1.3, -1.3].flatMap(x => [-.83, .83].map(z => (
        <group key={`${x}${z}`} position={[x, .33, z]}>
          <mesh geometry={geo.tyre} material={tyreMat} />
          <mesh geometry={geo.rim} material={rimMat} scale={[1, 1, .5]} />
        </group>
      )))}
      {[-.55, .55].map(z => (
        <group key={z}>
          <mesh position={[2.08, .72, z]} rotation-y={Math.PI / 2}><planeGeometry args={[.32, .12]} /><meshStandardMaterial color="#f5f3ea" emissive="#fff6e0" emissiveIntensity={.4} /></mesh>
          <mesh position={[-2.1, .78, z]} rotation-y={-Math.PI / 2}><planeGeometry args={[.28, .12]} /><meshStandardMaterial color="#7d0c0c" emissive="#a01010" emissiveIntensity={.3} /></mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * The street outside: pavements and carriageways on three sides of the hall, plane trees,
 * lanterns and parked cars, and rows of Haussmann buildings across the road. Behind the hall
 * is the blank party wall of the neighbouring building.
 */
export default function ParisStreet() {
  const ground = useMemo(() => ({ asphalt: asphaltMaps(512, 40), pavement: pavementMaps(512, 1) }), []);
  const pavement = useMemo(() => {
    const t = ground.pavement;
    for (const m of [t.map, t.roughnessMap, t.normalMap]) m.repeat.set(1 / 3, 1 / 3);
    return new THREE.MeshStandardMaterial({ ...t, color: "#ece6dc" });
  }, [ground]);
  const trees = useMemo(() => {
    const out: [number, number, number][] = [];
    const nearRow = NEAR_KERB - .9, farRow = FAR_KERB + 1.2;
    for (const x of [-6, 0, 6]) out.push([x, 0, -HALL - WALL_T - COURT / 2]);
    for (const s of [-1, 1]) {
      for (let z = -5.5; z <= HALL; z += 6) out.push([s * nearRow, 0, z]);
      for (let z = -30; z <= FAR_KERB - 2; z += 7.5) out.push([s * farRow, 0, z]);
    }
    for (let x = -NEAR_KERB + 1.5; x <= NEAR_KERB - 1; x += 6.5) out.push([x, 0, nearRow]);
    for (let x = -FAR_KERB + 3; x <= FAR_KERB - 2; x += 7.5) out.push([x, 0, farRow]);
    return out;
  }, []);
  const pave = (x: number, z: number, w: number, d: number, key: string) => (
    <mesh key={key} position={[x, .06, z]} rotation-x={-Math.PI / 2} material={pavement} receiveShadow>
      <planeGeometry args={[w, d]} />
    </mesh>
  );
  const ring = HALL + WALL_T, span = 2 * FACADE + 20;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -.02, 0]} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial {...ground.asphalt} color="#9a9a98" />
      </mesh>
      {/* Pavements around the hall and along the far side of each street. */}
      {pave(0, ring + PAVEMENT / 2, 2 * NEAR_KERB, PAVEMENT, "front")}
      {pave(-ring - PAVEMENT / 2, 0, PAVEMENT, 2 * ring, "left")}
      {pave(ring + PAVEMENT / 2, 0, PAVEMENT, 2 * ring, "right")}
      {pave(0, FAR_KERB + PAVEMENT / 2, span, PAVEMENT, "far-front")}
      {pave(-FAR_KERB - PAVEMENT / 2, -10, PAVEMENT, 2 * FAR_KERB + 20, "far-left")}
      {pave(FAR_KERB + PAVEMENT / 2, -10, PAVEMENT, 2 * FAR_KERB + 20, "far-right")}
      {/* Road markings: a dashed centre line on each carriageway. */}
      {Array.from({ length: 14 }, (_, i) => -40 + i * 6).flatMap(t => [
        <mesh key={`f${t}`} position={[t, -.005, (NEAR_KERB + FAR_KERB) / 2]} rotation-x={-Math.PI / 2}><planeGeometry args={[3, .14]} /><meshStandardMaterial color="#e6e3da" roughness={.7} /></mesh>,
        ...[-1, 1].map(s => <mesh key={`${s}${t}`} position={[s * (NEAR_KERB + FAR_KERB) / 2, -.005, t]} rotation-x={-Math.PI / 2}><planeGeometry args={[.14, 3]} /><meshStandardMaterial color="#e6e3da" roughness={.7} /></mesh>),
      ])}
      <group position={[0, 0, FACADE]} rotation-y={Math.PI}><Terrace length={2 * FAR_KERB} seed={11} /></group>
      <group position={[-FACADE, 0, -4]} rotation-y={Math.PI / 2}><Terrace length={2 * FACADE + 12} seed={23} /></group>
      <group position={[FACADE, 0, -4]} rotation-y={-Math.PI / 2}><Terrace length={2 * FACADE + 12} seed={37} /></group>
      {/* Behind the hall, a paved courtyard and the rear facades of the next block. */}
      {pave(0, -ring - COURT / 2, 2 * NEAR_KERB, COURT, "court")}
      <group position={[0, 0, -ring - COURT]}><Terrace length={2 * NEAR_KERB} seed={53} /></group>
      <Trees positions={trees} />
      {[-7, 3].flatMap(t => [
        <Lamp key={`l${t}`} position={[t + 1, 0, NEAR_KERB - .4]} />,
        <Lamp key={`a${t}`} position={[-NEAR_KERB + .4, 0, t]} />,
        <Lamp key={`b${t}`} position={[NEAR_KERB - .4, 0, -t]} />,
      ])}
      <Car position={[-6, 0, NEAR_KERB + 1.3]} rotation={0} color="#2f3e57" />
      <Car position={[3.5, 0, NEAR_KERB + 1.3]} rotation={0} color="#8c8f91" />
      <Car position={[-NEAR_KERB - 1.3, 0, 5]} rotation={Math.PI / 2} color="#6d1f1f" />
      <Car position={[NEAR_KERB + 1.3, 0, -3]} rotation={Math.PI / 2} color="#e7e4dc" />
      <Car position={[FAR_KERB - 1.3, 0, 9]} rotation={-Math.PI / 2} color="#1d1f22" />
    </group>
  );
}
