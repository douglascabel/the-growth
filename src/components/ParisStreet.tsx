import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SHOP_KINDS, WINDOW_KINDS, haussmannTerrace } from "@/lib/haussmann";
import { CAR_STYLES, carModel, contactShadow } from "@/lib/parked-cars";
import { ashlarMaps, asphaltMaps, pavementMaps, railingTexture, shopAtlas, windowAtlas, zincTexture } from "@/lib/procedural-textures";
import { HALL, WALL_T } from "./GalleryRoom";
import Still from "./Still";

/** Street layout in metres from the hall's centre. */
const PAVEMENT = 6, CARRIAGEWAY = 11;
const COURT = 9, NEAR_KERB = HALL + WALL_T + PAVEMENT, FAR_KERB = NEAR_KERB + CARRIAGEWAY, FACADE = FAR_KERB + PAVEMENT;

/** Invented number plates, one per model. */
const PLATES = { hatch: "GR-079-TH", saloon: "AU-999-OR", van: "ER-061-OS" };

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** One street front of Haussmann buildings, facing +z locally: six draw calls whatever its length. */
function Terrace({ length, seed, materials }: { length: number; seed: number; materials: ReturnType<typeof useFacadeMaterials> }) {
  const parts = useMemo(() => haussmannTerrace(length, seeded(seed)), [length, seed]);
  useEffect(() => () => { Object.values(parts).forEach(g => g.dispose()); }, [parts]);
  return <group>{(Object.keys(parts) as (keyof typeof parts)[]).map(k => <mesh key={k} geometry={parts[k]} material={materials[k]} renderOrder={k === "iron" ? 1 : 0} />)}</group>;
}
function useFacadeMaterials() {
  return useMemo(() => {
    const shop = shopAtlas(SHOP_KINDS);
    return {
      stone: new THREE.MeshStandardMaterial({ ...ashlarMaps(), roughness: 1, vertexColors: true, normalScale: new THREE.Vector2(.8, .8) }),
      trim: new THREE.MeshStandardMaterial({ roughness: .6, vertexColors: true }),
      // Panes mirror sky and trees over whatever stands behind them.
      windows: new THREE.MeshPhysicalMaterial({ map: windowAtlas(WINDOW_KINDS), roughness: .04, ior: 1.9, vertexColors: true }),
      shops: new THREE.MeshPhysicalMaterial({ map: shop, emissiveMap: shop, emissive: "#ffffff", emissiveIntensity: .55, roughness: .04, ior: 1.6, vertexColors: true }),
      iron: new THREE.MeshStandardMaterial({ map: railingTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .6, metalness: .3 }),
      roof: new THREE.MeshStandardMaterial({ map: zincTexture(), roughness: .5, metalness: .35, vertexColors: true }),
    };
  }, []);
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

const tyreMat = new THREE.MeshStandardMaterial({ color: "#131313", roughness: .92 });
const rimMat = new THREE.MeshStandardMaterial({ color: "#a9abad", metalness: 1, roughness: .28, side: THREE.DoubleSide });
/** Paris car colours: mostly greys, blacks and whites. */
const PAINTS = ["#1a1c1f", "#8f9396", "#e4e3de", "#4c5156", "#22304a", "#c9cbcb", "#5e1a1c", "#2f3a36", "#e8e6df", "#6f7377"];
type Parked = { street: number; x: number; z: number; yaw: number; colour: string };

/** Every parked car of one model, instanced street by street so a street out of view costs nothing. */
function Cars({ model, plate, cars: all }: { model: keyof typeof CAR_STYLES; plate: string; cars: Parked[] }) {
  const parts = useMemo(() => {
    const m = carModel(model, plate), pose = new THREE.Object3D(), pool = new THREE.PlaneGeometry(m.length + .7, 2.7).rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({ map: contactShadow(), color: "#000000", transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    return [0, 1, 2].map(street => all.filter(c => c.street === street)).filter(cars => cars.length).flatMap(cars => {
    const make = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      const mesh = new THREE.InstancedMesh(geometry, material, cars.length);
      cars.forEach((c, i) => { pose.position.set(c.x, y, c.z); pose.rotation.set(0, c.yaw, 0); pose.updateMatrix(); mesh.setMatrixAt(i, pose.matrix); });
      mesh.computeBoundingSphere();
      return mesh;
    };
    const body = make(m.body, m.paint, -.02);
    cars.forEach((c, i) => body.setColorAt(i, new THREE.Color(c.colour)));
    return [body, make(m.rubber, tyreMat, -.02), make(m.rims, rimMat, -.02),
      make(pool, poolMat, -.012)];
    });
  }, [model, plate, all]);
  useEffect(() => () => { parts.forEach(mesh => { mesh.geometry.dispose(); mesh.dispose(); }); }, [parts]);
  return <group>{parts.map((mesh, i) => <primitive key={i} object={mesh} />)}</group>;
}
/** Cars along the kerbs, nose to tail with the odd gap, split by model. */
function parkedCars(): Record<keyof typeof CAR_STYLES, Parked[]> {
  const rand = seeded(29), out: Record<keyof typeof CAR_STYLES, Parked[]> = { hatch: [], saloon: [], van: [] };
  const row = (street: number, from: number, to: number, place: (t: number) => { x: number; z: number; yaw: number }) => {
    for (let t = from; t < to - 4.6;) {
      const r = rand(), model = r > .84 ? "van" : r > .45 ? "hatch" : "saloon", L = CAR_STYLES[model].L;
      if (rand() > .2) { const p = place(t + L / 2); out[model].push({ street, x: p.x + (rand() - .5) * .08, z: p.z + (rand() - .5) * .08, yaw: p.yaw + (rand() - .5) * .03 + (rand() > .85 ? Math.PI : 0), colour: PAINTS[Math.floor(rand() * PAINTS.length)]! }); }
      t += L + .7 + rand() * .8;
    }
  };
  const near = NEAR_KERB + 1.15, far = FAR_KERB - 1.15;
  row(0, -NEAR_KERB + 1, NEAR_KERB, t => ({ x: t, z: near, yaw: 0 }));
  row(0, -FAR_KERB + 4, FAR_KERB - 4, t => ({ x: t, z: far, yaw: Math.PI }));
  for (const s of [-1, 1]) {
    row(s < 0 ? 1 : 2, -14, NEAR_KERB - 2, t => ({ x: s * near, z: t, yaw: s * Math.PI / 2 }));
    row(s < 0 ? 1 : 2, -20, FAR_KERB - 5, t => ({ x: s * far, z: t, yaw: -s * Math.PI / 2 }));
  }
  return out;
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
  const facades = useFacadeMaterials(), cars = useMemo(parkedCars, []);
  const kerbs: [number, number, number, number][] = [
    [0, NEAR_KERB, 2 * NEAR_KERB + .15, .15], [0, FAR_KERB, 2 * FAR_KERB + .15, .15],
    ...[-1, 1].flatMap((s): [number, number, number, number][] => [[s * NEAR_KERB, 0, .15, 2 * NEAR_KERB], [s * FAR_KERB, -10, .15, 2 * FAR_KERB + 20]]),
  ];
  return (
    <Still>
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
      <group position={[0, 0, FACADE]} rotation-y={Math.PI}><Terrace length={2 * FAR_KERB} seed={11} materials={facades} /></group>
      <group position={[-FACADE, 0, -4]} rotation-y={Math.PI / 2}><Terrace length={2 * FACADE + 12} seed={23} materials={facades} /></group>
      <group position={[FACADE, 0, -4]} rotation-y={-Math.PI / 2}><Terrace length={2 * FACADE + 12} seed={37} materials={facades} /></group>
      {/* Behind the hall, a paved courtyard and the rear facades of the next block. */}
      {pave(0, -ring - COURT / 2, 2 * NEAR_KERB, COURT, "court")}
      <group position={[0, 0, -ring - COURT]}><Terrace length={2 * NEAR_KERB} seed={53} materials={facades} /></group>
      <Trees positions={trees} />
      {[-7, 3].flatMap(t => [
        <Lamp key={`l${t}`} position={[t + 1, 0, NEAR_KERB - .4]} />,
        <Lamp key={`a${t}`} position={[-NEAR_KERB + .4, 0, t]} />,
        <Lamp key={`b${t}`} position={[NEAR_KERB - .4, 0, -t]} />,
      ])}
      {(Object.keys(cars) as (keyof typeof cars)[]).map(k => <Cars key={k} model={k} plate={PLATES[k]} cars={cars[k]} />)}
      {/* Granite kerbs. */}
      {kerbs.map(([x, z, w, d], i) => <mesh key={`k${i}`} position={[x, .02, z]} receiveShadow><boxGeometry args={[w, .1, d]} /><meshStandardMaterial color="#b9b4aa" roughness={.8} /></mesh>)}
    </Still>
  );
}
