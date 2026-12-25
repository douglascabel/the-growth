import { useMemo } from "react";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { useTexture } from "@react-three/drei";
import { cementColorUrl, cementSurfaceUrl } from "@/lib/scene-assets";
import Still from "./Still";
import { oldGlassNormal, plasterMaps } from "@/lib/procedural-textures";

/** Hall half-width and wall height in metres; the gable ridge rises to RIDGE. */
export const HALL = 7, WALL_H = 5.6, RIDGE = 8.3, WALL_T = .3;
/** Arched window: width, sill height and overall height to the crown. */
const WIN = { w: 1.7, sill: .5, h: 3.4 };
const WINDOW_CENTRES = [-4.8, -1.6, 1.6, 4.8];
/** Each opening along a wall run: its centre, and whether it is the entrance door. */
type Opening = { x: number; door?: boolean };
const WINDOWS: Opening[] = WINDOW_CENTRES.map(x => ({ x }));
/** The front wall's second bay is the entrance: a glazed steel double door under a fanlight. */
const ENTRANCE: Opening[] = WINDOW_CENTRES.map(x => ({ x, door: x === 1.6 }));
const DOOR = { w: WIN.w, h: WIN.sill + WIN.h, leaf: 2.55 };

function archPath(shape: THREE.Shape | THREE.Path, cx: number, w: number, y0: number, h: number) {
  const r = w / 2;
  shape.moveTo(cx - r, y0);
  shape.lineTo(cx + r, y0);
  shape.lineTo(cx + r, y0 + h - r);
  shape.absarc(cx, y0 + h - r, r, 0, Math.PI, false);
  shape.lineTo(cx - r, y0);
}

/** A wall with arched openings, extruded through its thickness; UVs run in metres. */
function wallGeometry(length: number, openings: Opening[]) {
  const s = new THREE.Shape();
  s.moveTo(-length / 2, 0); s.lineTo(length / 2, 0); s.lineTo(length / 2, WALL_H); s.lineTo(-length / 2, WALL_H); s.lineTo(-length / 2, 0);
  for (const o of openings) {
    const hole = new THREE.Path();
    if (o.door) archPath(hole, o.x, DOOR.w, 0, DOOR.h); else archPath(hole, o.x, WIN.w, WIN.sill, WIN.h);
    s.holes.push(hole);
  }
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
/**
 * Old drawn window glass: clear face on, mirroring the room and the sky at a glance (Fresnel), with
 * the faint waviness and green cast of century-old panes. Its reflections stay fully opaque
 * however clear the pane, which ordinary transparency would fade away.
 */
const glass = new THREE.MeshPhysicalMaterial({
  color: "#dcebe4", metalness: 0, roughness: .02, transparent: true, opacity: .07,
  envMapIntensity: 1.2, ior: 1.52, side: THREE.DoubleSide, depthWrite: false,
});
glass.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
    vec3 mirrored = totalSpecular;
    #ifdef USE_CLEARCOAT
      mirrored += clearcoatSpecularDirect + clearcoatSpecularIndirect;
    #endif
    float glint = clamp( max( mirrored.r, max( mirrored.g, mirrored.b ) ), 0.0, 1.0 );
    float facing = abs( dot( normalize( vViewPosition ), normal ) );
    diffuseColor.a = clamp( opacity + 0.9 * pow( 1.0 - facing, 4.0 ) + glint * 0.6, 0.0, 0.92 );
    #include <opaque_fragment>`);
};
/** The street as seen from the middle of the hall, photographed once by HallReflections for the sandblasted panes. */
export const STREET_EYE = new THREE.Vector3(0, 1.5, 0);
export const streetView: { value: THREE.CubeTexture | null } = { value: null };
/** Panes are sandblasted up to here: the windows' two lower rows, and the glass of the entrance doors. */
const FROST_TOP = WIN.sill + 1.8;
/**
 * Lightly sandblasted glass. It scatters what is behind it: the street's picture is looked up where
 * the line of sight lands outside and smeared over a degree or two, under a pale veil lit by the room.
 * Being opaque it costs less than real see-through blur, which would draw the whole scene again.
 */
const frosted = new THREE.MeshStandardMaterial({ color: "#626866", roughness: .6, metalness: 0, side: THREE.DoubleSide });
frosted.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, { streetView, streetEye: { value: STREET_EYE } });
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vPane;")
    .replace("#include <project_vertex>", "#include <project_vertex>\nvPane = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vPane;\nuniform samplerCube streetView;\nuniform vec3 streetEye;")
    .replace("#include <emissivemap_fragment>", `
      vec3 ray = normalize( vPane - cameraPosition ) + 1e-5;
      // The street as a box round the hall: parked cars 15 m out, paving below.
      vec3 reach = ( mix( vec3( -15.0, 0.0, -15.0 ), vec3( 15.0, 30.0, 15.0 ), step( 0.0, ray ) ) - vPane ) / ray;
      vec3 seen = normalize( vPane + ray * min( reach.x, min( reach.y, reach.z ) ) - streetEye );
      vec3 across = normalize( cross( seen, vec3( 0.0, 1.0, 0.0 ) ) ), up = cross( across, seen );
      vec3 street = textureLod( streetView, seen, 1.0 ).rgb;
      for ( int i = 0; i < 12; i ++ ) {
        float turn = float( i ) * 2.39996, away = 0.017 * sqrt( ( float( i ) + 0.7 ) / 12.0 );
        street += textureLod( streetView, seen + away * ( cos( turn ) * across + sin( turn ) * up ), 1.0 ).rgb;
      }
      totalEmissiveRadiance += 0.85 * mix( street / 13.0, textureLod( streetView, seen, 6.0 ).rgb, 0.18 );`);
};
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
    const pane = new THREE.Shape(); archPath(pane, 0, WIN.w, FROST_TOP, WIN.sill + WIN.h - FROST_TOP);
    return { bars, pane: new THREE.ShapeGeometry(pane, 32), ring: new THREE.TorusGeometry(r - .03, .03, 8, 40, Math.PI) };
  }, [r, spring]);
  return (
    <group position={[x, 0, 0]}>
      {parts.bars.map((b, i) => <mesh key={i} position={b.p} material={steel} castShadow><boxGeometry args={b.s} /></mesh>)}
      <mesh geometry={parts.ring} position={[0, spring, 0]} material={steel} castShadow />
      <mesh geometry={parts.pane} material={glass} renderOrder={2} />
      <mesh position={[0, (WIN.sill + FROST_TOP) / 2, 0]} material={frosted}><planeGeometry args={[WIN.w, FROST_TOP - WIN.sill]} /></mesh>
      {/* Stone sill on the street side. */}
      <mesh position={[0, WIN.sill - .04, -WALL_T / 2 - .03]} receiveShadow castShadow>
        <boxGeometry args={[WIN.w + .2, .08, .14]} />
        <meshStandardMaterial color="#d9d3c6" roughness={.8} />
      </mesh>
    </group>
  );
}

/**
 * Entrance: two glazed steel leaves with solid kick panels and long bar handles, and a fixed
 * arched fanlight above the transom, set in the wall's thickness.
 */
function DoubleDoor({ x }: { x: number }) {
  const r = DOOR.w / 2, spring = DOOR.h - r;
  const parts = useMemo(() => {
    const fan = new THREE.Shape();
    fan.moveTo(-r, DOOR.leaf); fan.lineTo(r, DOOR.leaf); fan.lineTo(r, spring); fan.absarc(0, spring, r, 0, Math.PI, false); fan.lineTo(-r, DOOR.leaf);
    return { fan: new THREE.ShapeGeometry(fan, 32), ring: new THREE.TorusGeometry(r - .03, .03, 8, 40, Math.PI) };
  }, [r, spring]);
  const leafW = DOOR.w / 2 - .02;
  return (
    <group position={[x, 0, 0]}>
      {[-1, 1].map(side => (
        <group key={side} position={[side * (leafW / 2 + .01), 0, 0]}>
          {/* Leaf frame. */}
          {[-1, 1].map(e => <mesh key={e} position={[e * (leafW / 2 - .03), DOOR.leaf / 2, 0]} material={steel} castShadow><boxGeometry args={[.06, DOOR.leaf, .06]} /></mesh>)}
          {[.03, 1.0, DOOR.leaf - .03].map(y => <mesh key={y} position={[0, y, 0]} material={steel} castShadow><boxGeometry args={[leafW, .06, .06]} /></mesh>)}
          {/* Kick panel and glass. */}
          <mesh position={[0, .52, 0]} material={steel} castShadow><boxGeometry args={[leafW - .06, .94, .025]} /></mesh>
          <mesh position={[0, (1.0 + DOOR.leaf) / 2, 0]} material={frosted}><planeGeometry args={[leafW - .06, DOOR.leaf - 1.06]} /></mesh>
          {/* Vertical bar handles on both faces, next to the meeting stiles. */}
          {[-1, 1].map(f => (
            <mesh key={f} position={[-side * (leafW / 2 - .12), 1.05, f * .07]} castShadow>
              <cylinderGeometry args={[.014, .014, .62, 12]} />
              <meshStandardMaterial color="#b9b6ae" metalness={1} roughness={.25} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, DOOR.leaf + .03, 0]} material={steel} castShadow><boxGeometry args={[DOOR.w, .08, .08]} /></mesh>
      <mesh geometry={parts.ring} position={[0, spring, 0]} material={steel} castShadow />
      <mesh geometry={parts.fan} material={glass} renderOrder={2} />
      {/* Stone threshold. */}
      <mesh position={[0, .01, 0]} receiveShadow><boxGeometry args={[DOOR.w + .1, .02, WALL_T + .1]} /><meshStandardMaterial color="#cfc9bd" roughness={.75} /></mesh>
    </group>
  );
}

/** One wall run with its openings, placed so local -z faces the street. */
function Wall({ position, rotation, wall, plaster, openings = WINDOWS }: { position: [number, number, number]; rotation: number; wall: THREE.BufferGeometry; plaster: THREE.Material; openings?: Opening[] }) {
  return (
    <group position={position} rotation-y={rotation}>
      <mesh geometry={wall} material={plaster} castShadow receiveShadow />
      {openings.map(o => o.door ? <DoubleDoor key={o.x} x={o.x} /> : <ArchedWindow key={o.x} x={o.x} />)}
    </group>
  );
}

RectAreaLightUniformsLib.init();
const PENDANT = { length: 5, y: 3.9 };
const blackAluminium = new THREE.MeshStandardMaterial({ color: "#121314", metalness: .6, roughness: .35 });
/**
 * Minimal linear pendant: a 5 m black aluminium profile on two steel wires, with an opal
 * diffuser underneath. A rect-area light gives the soft, even downlight such a fixture casts.
 */
function LinearPendant({ x }: { x: number }) {
  return (
    <group position={[x, PENDANT.y, 0]}>
      <mesh material={blackAluminium} castShadow><boxGeometry args={[.05, .06, PENDANT.length]} /></mesh>
      <mesh position={[0, -.031, 0]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[.04, PENDANT.length - .02]} />
        <meshStandardMaterial color="#fff6e8" emissive="#ffe9cc" emissiveIntensity={4} toneMapped={false} />
      </mesh>
      {[-1, 1].map(e => (
        <mesh key={e} position={[0, (WALL_H - .2 - PENDANT.y) / 2, e * (PENDANT.length / 2 - .4)]}>
          <cylinderGeometry args={[.003, .003, WALL_H - .2 - PENDANT.y, 4]} />
          <meshStandardMaterial color="#8a8a8a" metalness={1} roughness={.3} />
        </mesh>
      ))}
      <rectAreaLight args={["#ffe4c4", 3.2, .05, PENDANT.length]} position={[0, -.04, 0]} rotation-x={-Math.PI / 2} />
    </group>
  );
}
/** Spot on a ceiling track: a small black cylinder aimed at `target`, warm and narrow. */
function TrackSpot({ at, target, shadow = false }: { at: [number, number, number]; target: [number, number, number]; shadow?: boolean }) {
  const { light, quaternion } = useMemo(() => {
    const light = new THREE.SpotLight("#ffdcb4", shadow ? 260 : 34, 16, shadow ? .31 : .36, .8, 2);
    if (shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(2048, 2048);
      Object.assign(light.shadow.camera, { near: 1.5, far: 8 });
      light.shadow.bias = -.0004;
      light.shadow.normalBias = .01;
      light.shadow.radius = 6;
      light.shadow.autoUpdate = false; // ShadowPacer decides when
    }
    light.position.set(...at);
    light.target.position.set(...target);
    const dir = new THREE.Vector3(...target).sub(new THREE.Vector3(...at)).normalize();
    return { light, quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir) };
  }, [at, target, shadow]);
  return (
    <group>
      <primitive object={light} />
      <primitive object={light.target} />
      <group position={at} quaternion={quaternion}>
        <mesh position={[0, .08, 0]} material={blackAluminium}><cylinderGeometry args={[.045, .045, .16, 20]} /></mesh>
        <mesh position={[0, -.001, 0]} rotation-x={Math.PI / 2}><circleGeometry args={[.035, 20]} /><meshStandardMaterial color="#fff1dc" emissive="#ffe2bd" emissiveIntensity={6} toneMapped={false} /></mesh>
      </group>
    </group>
  );
}
/** The room's artificial light: two linear pendants and a short track of spots on the work. */
/** The key spot, on the truss nearest the entrance: low enough an angle to throw the robot's and tower's shadows across the floor. */
const SPOT_AT: [number, number, number] = [3.1, WALL_H - .42, 4], SPOT_ON: [number, number, number] = [.45, .35, .15];
function GalleryLights() {
  const trackY = WALL_H - .3;
  return (
    <group>
      <LinearPendant x={-2.2} />
      <LinearPendant x={2.2} />
      <mesh position={[0, trackY + .03, 1]} material={blackAluminium}><boxGeometry args={[4.2, .035, .035]} /></mesh>
      <TrackSpot at={[-1.4, trackY, 1]} target={[0, .6, 0]} />
      <TrackSpot at={SPOT_AT} target={SPOT_ON} shadow />
      <TrackSpot at={[1.8, trackY, 1]} target={[.9, 0, .7]} />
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

/** Metres of floor covered by one tile of the cement maps. */
const CEMENT_TILE = 5.2;
/**
 * The floor: one pour of matte cement with worn, pitted patches. The tile is laid twice, the second
 * time turned and at another scale, so it never visibly repeats across the hall.
 */
function useCement() {
  const [map, surface] = useTexture([cementColorUrl, cementSurfaceUrl]) as [THREE.Texture, THREE.Texture];
  return useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    for (const texture of [map, surface]) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.setScalar(2 * HALL / CEMENT_TILE); texture.anisotropy = 16; }
    const material = new THREE.MeshStandardMaterial({ map, normalMap: surface, normalScale: new THREE.Vector2(.55, .55), roughness: 1, metalness: 0, color: "#87807a" });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <map_fragment>", `
          vec2 turned = mat2( 0.788, 0.616, -0.616, 0.788 ) * vMapUv * 0.37 + 0.31;
          vec3 near = texture2D( map, vMapUv ).rgb, wide = texture2D( map, turned ).rgb;
          diffuseColor.rgb *= near * mix( vec3( 1.0 ), wide / 0.30, 0.75 );`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * texture2D( normalMap, vNormalMapUv ).b;")
        // Blue carries roughness, so the normal's height is rebuilt from the other two channels.
        .replace("#include <normal_fragment_maps>", `
          vec3 mapN; mapN.xy = ( texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0 ) * normalScale;
          mapN.z = sqrt( max( 0.0, 1.0 - dot( mapN.xy, mapN.xy ) ) );
          normal = normalize( tbn * mapN );`);
    };
    return material;
  }, [map, surface]);
}
/**
 * A 14 m square exhibition hall in a Paris courtyard building: matte cement slab,
 * plastered walls with arched steel windows on every side, and a pitched timber roof on
 * steel trusses with a long skylight down each slope.
 */
export default function GalleryRoom() {
  useMemo(() => { glass.normalMap ??= oldGlassNormal(); glass.normalScale.set(.05, .05); }, []);
  const floor = useCement();
  const walls = useMemo(() => {
    const plaster = plasterMaps(512, .35);
    const material = new THREE.MeshStandardMaterial({ ...plaster, normalScale: new THREE.Vector2(.3, .3), color: "#efece4", roughness: 1 });
    return { material, long: wallGeometry(2 * HALL + 2 * WALL_T, WINDOWS), front: wallGeometry(2 * HALL + 2 * WALL_T, ENTRANCE), gable: gableGeometry() };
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
    <Still>
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={floor}>
        <planeGeometry args={[2 * HALL, 2 * HALL]} />
      </mesh>
      {/* Skirting shadow line where the slab meets the walls. */}
      <Wall position={[-HALL - WALL_T / 2, 0, 0]} rotation={Math.PI / 2} wall={walls.long} plaster={walls.material} />
      <Wall position={[HALL + WALL_T / 2, 0, 0]} rotation={-Math.PI / 2} wall={walls.long} plaster={walls.material} />
      <Wall position={[0, 0, -HALL - WALL_T / 2]} rotation={0} wall={walls.long} plaster={walls.material} />
      <Wall position={[0, 0, HALL + WALL_T / 2]} rotation={Math.PI} wall={walls.front} plaster={walls.material} openings={ENTRANCE} />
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
      <GalleryLights />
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
    </Still>
  );
}
