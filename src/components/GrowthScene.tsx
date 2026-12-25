import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader, DRACO_GLTF_CONFIG } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls, PerformanceMonitor, Sky, useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { SMAAPreset, ToneMappingMode } from "postprocessing";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import * as THREE from "three";
import { GRIPPER_SCALE, GRIPPER_TOOL_OFFSET, RIG, ROBOT_BASE, ROBOT_MODEL_YAW, ROBOT_SCALE, createSim, jawPose, rigProfileFromBones, solveIK, stepSim, type RigProfile, type Vec, type WristPose } from "@/lib/growth-sim";
import { addLingotUVs, lingotGeometry } from "@/lib/lingot-geometry";
import { photographSunScreen, screenSun } from "@/lib/sun-screen";
import { createSoundscape, type Soundscape } from "@/lib/soundscape";
import { mergeStatic } from "@/lib/merge-static";
import { paintMaps } from "@/lib/procedural-textures";
import { goldCavityUrl, goldColorUrl, goldReliefUrl, goldRoughnessUrl, robotUrl } from "@/lib/scene-assets";
import GalleryRoom, { HALL_EYE, STREET_EYE, streetView } from "./GalleryRoom";
import ParisStreet from "./ParisStreet";
import GoldStock from "./GoldStock";
import SupplyCables from "./SupplyCables";


const PLAN_BUDGET_MS = 4;
// The stamped "1000g / FINE GOLD / 999.9" and logo are relief and cavity maps baked by
// scripts/bake-gold-bar.mjs from the detailed gold-bar.glb.
const goldTextureUrls = [goldColorUrl, goldRoughnessUrl, goldReliefUrl, goldCavityUrl];
/** Asked for as soon as the scene's code runs, so the physics engine and the model decoder arrive alongside the artwork. */
const physicsModule = import("@/lib/growth-physics");
const dracoLoader = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG).preload();
/** KR 16 R2010 pivots plus the lever gripper's moving parts, by their authored node names. */
const robotJointNames = ["A1", "A2", "A3", "A4", "A5", "A6", "robot contact surface",
  "Lever.O.001", "Lever.O.002", "Lever.u.001", "Lever.u.002", "Finger-oben", "Finger-unten",
  "Fingertip.o", "Fingertip.u"] as const;
type RobotJointName = typeof robotJointNames[number];
type RobotRigData = {
  joints:Map<RobotJointName,THREE.Object3D>;
  restQuaternion:Map<RobotJointName,THREE.Quaternion>;
  axes:{ yaw:THREE.Vector3; shoulder:THREE.Vector3; elbow:THREE.Vector3; forearm:THREE.Vector3; wrist:THREE.Vector3; roll:THREE.Vector3; lever:THREE.Vector3 };
};
const robotRigProfiles = new WeakMap<THREE.Group, RigProfile>();
const robotRigData = new WeakMap<THREE.Group, RobotRigData>();

function prepareRobot(scene: THREE.Group) {
  const joints = new Map<RobotJointName, THREE.Object3D>();
  // GLTFLoader sanitizes node names ("Lever.O.001" -> "LeverO001", spaces -> "_").
  const bySanitizedName = new Map(robotJointNames.map(name => [THREE.PropertyBinding.sanitizeNodeName(name), name]));
  // Annotations, not hardware: the direction arrows on the clamp and A6 levers (Material.009 / .010)
  // and the raised "+ A1 -" to "+ A6 -" axis markers.
  const arrows = new Set(["Clamp.lever", "A6-Lever", "TXT-A1", "TXTA2", "TXTA3", "TXTA4", "TXTA5", "TXTA6"].map(name => THREE.PropertyBinding.sanitizeNodeName(name)));
  scene.traverse((object) => {
    const name = bySanitizedName.get(object.name);
    if (name && !joints.has(name)) joints.set(name, object);
    if (arrows.has(object.name)) object.visible = false;
    if ((object as THREE.Mesh).isMesh) {
      const mesh = object as THREE.Mesh;
      // Bolt heads cast nothing visible, but there are 73,000 vertices of them in every shadow map.
      mesh.geometry.computeBoundingSphere();
      mesh.castShadow = (mesh.geometry.boundingSphere?.radius ?? 1) > .025;
      mesh.receiveShadow = true;
    }
  });
  for (const name of robotJointNames) {
    if (!joints.has(name)) throw new Error(`Missing ${name} node in ${robotUrl}`);
  }
  paintRobot(scene);
  const joint = (name:RobotJointName) => joints.get(name)!;
  // The authored hand opens 50 mm; scale it so the open pads clear a 62 mm bar.
  joint("robot contact surface").scale.multiplyScalar(GRIPPER_SCALE);
  scene.updateMatrixWorld(true);
  const worldPosition = (name:RobotJointName) => joint(name).getWorldPosition(new THREE.Vector3());
  const tuple = (v:THREE.Vector3):Vec => [v.x,v.y,v.z];
  const pads = new THREE.Box3().setFromObject(joint("Fingertip.o")).getCenter(new THREE.Vector3())
    .add(new THREE.Box3().setFromObject(joint("Fingertip.u")).getCenter(new THREE.Vector3())).multiplyScalar(.5);
  const a5 = worldPosition("A5");
  const toolAxis = pads.clone().sub(a5).normalize();
  const tool = pads.clone().addScaledVector(toolAxis, GRIPPER_TOOL_OFFSET);
  robotRigProfiles.set(scene,rigProfileFromBones({
    track:tuple(scene.getWorldPosition(new THREE.Vector3())),
    a1:tuple(worldPosition("A1")), a2:tuple(worldPosition("A2")), a3:tuple(worldPosition("A3")),
    a5:tuple(a5), tool:tuple(tool),
  }));
  const axisInJointFrame = (name:RobotJointName,axis:THREE.Vector3) =>
    axis.clone().applyQuaternion(joint(name).getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
  // Pitch axes: forward x up, so a positive rotation raises a link, as the solver assumes.
  const forward = new THREE.Vector3(a5.x, 0, a5.z).sub(new THREE.Vector3(worldPosition("A1").x, 0, worldPosition("A1").z)).normalize();
  const pitch = forward.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  // Levers swing about the gripper frame's Z; their parent frame is that gripper frame.
  const lever = new THREE.Vector3(0, 0, 1);
  robotRigData.set(scene,{
    joints,
    restQuaternion:new Map(robotJointNames.map(name=>[name,joint(name).quaternion.clone()])),
    axes:{
      yaw:axisInJointFrame("A1",new THREE.Vector3(0,1,0)),
      shoulder:axisInJointFrame("A2",pitch),
      elbow:axisInJointFrame("A3",pitch),
      // A4 rolls the wrist about the forearm, which points forward at rest like the flange.
      forearm:axisInJointFrame("A4",forward),
      wrist:axisInJointFrame("A5",pitch),
      roll:axisInJointFrame("A6",toolAxis),
      lever,
    },
  });
  // Rest pose, right scale: gather the parts that move together into a few meshes per axis.
  const pivots = new Set<THREE.Object3D>(joints.values());
  mergeStatic(scene, object => pivots.has(object));
  return scene;
}

/**
 * KUKA orange is enamel on cast aluminium: a satin base under a clear coat with a fine
 * orange-peel ripple, so highlights break up the way real painted metal does. The black
 * motor housings get a duller powder coat.
 */
function paintRobot(scene: THREE.Object3D) {
  const peel = paintMaps(512, 8);
  const done = new Map<THREE.Material, THREE.Material>();
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const source = mesh.material as THREE.MeshPhysicalMaterial;
    const orange = source.name.startsWith("Orange-housing"), motor = source.name.startsWith("Motor-black");
    if (!orange && !motor) return;
    let paint = done.get(source);
    if (!paint) {
      const m = source.clone();
      m.metalness = 0;
      m.roughness = orange ? 1 : 1.3;
      m.roughnessMap = peel.roughnessMap;
      m.normalMap = peel.normalMap;
      m.normalScale = new THREE.Vector2(orange ? .18 : .35, orange ? .18 : .35);
      m.clearcoat = orange ? .75 : .25;
      m.clearcoatRoughness = orange ? .16 : .4;
      m.clearcoatNormalMap = peel.normalMap;
      m.clearcoatNormalScale = new THREE.Vector2(.35, .35);
      if (motor) m.color.set("#121314");
      paint = m;
      done.set(source, paint);
    }
    mesh.material = paint;
  });
}

function useGoldMaterial() {
  const textures = useTexture(goldTextureUrls) as THREE.Texture[];
  const [colorMap, roughnessMap, reliefMap, cavityMap] = textures as [THREE.Texture, THREE.Texture, THREE.Texture, THREE.Texture];
  return useMemo(() => {
    colorMap.colorSpace = THREE.SRGBColorSpace;
    for (const texture of [colorMap, roughnessMap]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 8;
    }
    // The stamping maps cover the top once, on the second UV set.
    for (const texture of [reliefMap, cavityMap]) {
      texture.channel = 1;
      texture.anisotropy = 16;
    }
    return new THREE.MeshPhysicalMaterial({
      // The supplied wear maps give the surface life, and at full strength the satin of cast gold
      // handled for years rather than a mirror's polish; the tint is the gold alloy colour.
      color: "#e0ab38", map: colorMap, roughnessMap, metalness: 1, roughness: 1, envMapIntensity: 1.15,
      bumpMap: reliefMap, bumpScale: GOLD_STAMP_DEPTH, aoMap: cavityMap, aoMapIntensity: 1,
    });
  }, [colorMap, roughnessMap, reliefMap, cavityMap]);
}
/** Bump strength for the stamped lettering, tuned against the baked 0.3 mm relief span. */
const GOLD_STAMP_DEPTH = 1.2;

/** The prepared robot; `undefined` while it loads, `null` if it could not be. */
function useOptionalRobot() {
  const [object, setObject] = useState<THREE.Group | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(robotUrl, (gltf) => {
      try {
        const scene = prepareRobot(gltf.scene);
        if (live) setObject(scene);
      } catch (error) {
        console.error(`Could not prepare the KUKA rig from ${robotUrl}`, error);
        if (live) setObject(null);
      }
    }, undefined, (error) => {
      console.error(`Could not load the KUKA rig from ${robotUrl}`, error);
      if (live) setObject(null);
    });
    return () => { live = false; };
  }, []);
  return object;
}

function useLingotGeometry() {
  const geometry = useMemo(() => addLingotUVs(lingotGeometry()), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

function Robot({ sim, obj }: { sim: ReturnType<typeof createSim>; obj:THREE.Group|null }) {
  const rig = useMemo(() => {
    if (!obj) return null;
    const data = robotRigData.get(obj);
    if (!data) throw new Error(`Missing live joint data in ${robotUrl}`);
    return data;
  }, [obj]);
  const rotation = useMemo(() => new THREE.Quaternion(), []);
  const wristRef = useRef<WristPose | undefined>(undefined);
  useFrame(() => {
    if (!rig) return;
    // Follow the previous wrist branch so the forearm and flange never flip half a turn.
    // The sim commands the joints (point-to-point moves interpolate them directly); draw those.
    const ik = sim.joints ?? solveIK(sim.tool, sim.toolYaw, sim.rig, sim.toolTilt, wristRef.current, sim.toolRoll);
    wristRef.current = { forearm: ik.forearm, wrist: ik.wrist, roll: ik.roll };
    const turn = (name:RobotJointName, axis:THREE.Vector3, angle:number) => {
      rotation.setFromAxisAngle(axis, angle);
      rig.joints.get(name)!.quaternion.copy(rig.restQuaternion.get(name)!).multiply(rotation);
    };
    turn("A1", rig.axes.yaw, ik.yaw);
    turn("A2", rig.axes.shoulder, ik.shoulder);
    turn("A3", rig.axes.elbow, ik.elbow);
    turn("A4", rig.axes.forearm, ik.forearm);
    turn("A5", rig.axes.wrist, ik.wrist);
    turn("A6", rig.axes.roll, ik.roll);
    // Parallel levers: both links swing together and the finger counter-rotates to stay square.
    const { angle } = jawPose(sim.jaw);
    for (const name of ["Lever.O.001", "Lever.O.002"] as const) turn(name, rig.axes.lever, angle);
    for (const name of ["Lever.u.001", "Lever.u.002"] as const) turn(name, rig.axes.lever, -angle);
    turn("Finger-oben", rig.axes.lever, -angle);
    turn("Finger-unten", rig.axes.lever, angle);
  });
  return (
    <group position={[ROBOT_BASE.x, ROBOT_BASE.y, ROBOT_BASE.z]} scale={ROBOT_SCALE}>
      {obj ? <group rotation-y={ROBOT_MODEL_YAW}><primitive object={obj} /></group> : null}
    </group>
  );
}

function Bars({ sim, geometry, material }: { sim: ReturnType<typeof createSim>; geometry: THREE.BufferGeometry; material: THREE.Material }) {
  const instances = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const mesh = instances.current;
    if (!mesh) return;
    sim.bars.forEach((b, i) => {
      dummy.position.set(...b.p);
      if (b.q) dummy.quaternion.set(b.q.x, b.q.y, b.q.z, b.q.w);
      else dummy.rotation.set(b.pitch, b.yaw, b.roll);
      dummy.scale.setScalar(b.visible ? 1 : 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={instances} args={[geometry, material, sim.bars.length]} castShadow receiveShadow frustumCulled={false} />
  );
}

function Stepper({ sim, geometry, robot, speed, sound }: { sim: ReturnType<typeof createSim>; geometry: THREE.BufferGeometry; robot:THREE.Group|null; speed:number; sound:Soundscape|null }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls);
  const gl = useThree((state) => state.gl);
  const n = useRef(0);
  const ready = useRef(false);
  useEffect(() => {
    let live = true;
    ready.current = false;
    physicsModule.then(m => m.createDynamics()).then(physics => { if (live) {sim.physics = physics; ready.current = true;} else physics.reset(); });
    return () => {live = false;ready.current = false;sim.physics?.reset();};
  }, [sim, geometry]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const debug = {
      state: sim, robot, camera, controls, gl,
      sim: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) stepSim(sim, 1 / 60); },
    };
    Object.assign(window, { __growth: debug });
    return () => { Reflect.deleteProperty(window, "__growth"); };
  }, [sim, robot, camera, controls, gl]);
  useEffect(() => {
    if (!sound) return;
    sim.onImpact = sound.impact;
    return () => { delete sim.onImpact; };
  }, [sim, sound]);
  useFrame((_, d) => {
    // Playback speed runs the robot's clock faster; falling bars keep real-time gravity.
    if (ready.current) stepSim(sim, d, speed);
    if (ready.current) sound?.update(sim, d, camera);
    if (ready.current && ++n.current === 3) document.querySelector("#growth")?.setAttribute("data-scene-ready", "1");
  }, -1);
  return null;
}

/**
 * Works out the scene's own indirect light, one picture per frame, behind the curtain. A single
 * chain, so inside and outside always agree: the sky and the sun light the street, whose picture
 * lights the street again and shows through the sandblasted panes; then sky, street, sun and lamps
 * light the hall, whose picture lights and is mirrored by everything in it.
 */
function DaylightChain({ street, hall, movers, size, onReady }: { street: React.RefObject<THREE.Group | null>; hall: React.RefObject<THREE.Group | null>; movers: React.RefObject<THREE.Group | null>; size: number; onReady: () => void }) {
  const { gl, scene } = useThree();
  const kit = useMemo(() => {
    const cube = () => new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    return { pmrem: new THREE.PMREMGenerator(gl), outside: cube(), inside: cube(), lit: { street: null, hall: null } as Record<"street" | "hall", THREE.WebGLRenderTarget | null> };
    // The size is settled before the first picture.
  }, [gl]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = useRef(0), stage = useRef(0);
  useLayoutEffect(() => {
    // A dark stand-in, so every shader is built for reflections from the start and only once.
    const dark = kit.pmrem.fromScene(new THREE.Scene(), 0, .1, 100, { size });
    scene.environment = dark.texture;
    scene.environmentIntensity = INDOOR_LIGHT;
    return () => dark.dispose();
  }, [kit, scene]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(() => {
    // A few frames first, so textures and shadows are in place.
    if (stage.current > STREET_PICTURES + HALL_PICTURES || !street.current || !hall.current || ++frames.current < 8) return;
    const without = (groups: (THREE.Object3D | null)[], draw: () => void) => {
      const hidden: THREE.Object3D[] = [];
      // Only meshes: hiding the lamps as well would build every street shader a second time.
      for (const group of groups) group?.traverse((object) => { if ((object as THREE.Mesh).isMesh && object.visible) hidden.push(object); });
      hidden.forEach((object) => { object.visible = false; });
      draw();
      hidden.forEach((object) => { object.visible = true; });
    };
    const light = (of: "street" | "hall", picture: THREE.WebGLCubeRenderTarget) => {
      const last = kit.lit[of], lit = kit.lit[of] = kit.pmrem.fromCubemap(picture.texture);
      last?.dispose();
      return lit.texture;
    };
    const step = stage.current++;
    if (step === 0) {
      for (const group of [street, hall, movers]) if (group.current) screenSun(group.current);
      without([hall.current, movers.current], () => { photographSunScreen(gl, scene, SUN, size * 6); });
    } else if (step <= STREET_PICTURES) {
      without([hall.current, movers.current], () => {
        const eye = new THREE.CubeCamera(.1, 400, kit.outside);
        eye.position.copy(STREET_EYE);
        eye.update(gl, scene);
      });
      const lit = light("street", kit.outside);
      street.current.traverse((object) => {
        const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (material?.isMeshStandardMaterial) { material.envMap = lit; material.envMapIntensity = 1; }
      });
      streetView.value = kit.outside.texture;
    } else {
      without([movers.current], () => {
        const eye = new THREE.CubeCamera(.1, 400, kit.inside);
        eye.position.copy(HALL_EYE);
        eye.update(gl, scene);
      });
      scene.environment = light("hall", kit.inside);
    }
    if (stage.current <= STREET_PICTURES + HALL_PICTURES) return;
    kit.pmrem.dispose();
    kit.inside.dispose();
    onReady();
  });
  return null;
}
/** Each further picture adds one more bounce of light. */
const STREET_PICTURES = 3, HALL_PICTURES = 4;

/** Calls back once the finished scene has been drawn a few times, with nothing left to change. */
function Settled({ sim, done, onReady }: { sim: ReturnType<typeof createSim>; done: boolean; onReady: () => void }) {
  const drawn = useRef(0), failed = useRef(false);
  const scene = useThree(state => state.scene);
  useEffect(() => { physicsModule.catch(() => { failed.current = true; }); }, []);
  useEffect(() => { if (done) screenSun(scene); }, [done, scene]);
  useFrame(() => { if (done && (sim.physics || failed.current) && ++drawn.current === 12) onReady(); });
  return null;
}

/**
 * Redraws the two shadow maps in turn, one per frame. Each is then a sixtieth of a second old at
 * most, which no eye can tell, for half the work.
 */
function ShadowPacer() {
  const scene = useThree(state => state.scene), lights = useRef<(THREE.SpotLight | THREE.DirectionalLight)[]>([]), turn = useRef(0);
  useFrame(() => {
    if (lights.current.length < 2) { lights.current = []; scene.traverse(o => { if ((o as THREE.Light).isLight && o.castShadow) lights.current.push(o as THREE.SpotLight); }); }
    const all = lights.current, warm = turn.current < 12;
    all.forEach((light, i) => { if ((warm || i === turn.current % all.length)) light.shadow.needsUpdate = true; });
    turn.current++;
  });
  return null;
}

/** Strength of the hall's own bounced light. */
const INDOOR_LIGHT = 1.6;
/** The camera's exposure: set for the room, so the street outside is a little bright, as to an eye indoors. */
const EXPOSURE = 1.9;
/** Late-morning sun over Paris: it rakes through the street-side windows onto the slab. */
const SUN = new THREE.Vector3(-.52, .56, .64).normalize();

/**
 * Render quality tier. Chrome and Edge on a desktop start high; Safari, whose WebGL runs
 * through Metal translation, and phones or low-core machines start at medium. A frame-rate
 * monitor steps down (pixel ratio, shadow resolution, then ambient occlusion and bloom) if
 * the scene cannot hold its frame rate, and back up when it can.
 */
type Quality = 0 | 1 | 2;
const QUALITY = {
  dpr: [[1, 1.25], [1, 1.75], [1, 2]] as [number, number][],
  shadow: [2048, 4096, 4096],
};
function initialQuality(): Quality {
  if (typeof navigator === "undefined") return 1;
  const ua = navigator.userAgent, safari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  const mobile = /iPhone|iPad|Android|Mobile/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  if (mobile) return 0;
  return safari || (navigator.hardwareConcurrency ?? 8) <= 4 ? 1 : 2;
}

/** Fixed for the visit: what the picture is made of never changes while someone looks at it. */
const START = initialQuality();

/** The occlusion pass redraws the whole scene twice more for transparent objects; the window panes do not need it. */
const opaqueOnly = (pass: { configuration: { transparencyAware: boolean } } | null) => {
  if (pass) Object.assign(pass, { autoDetectTransparency: false }).configuration.transparencyAware = false;
};

/** A camera balanced for daylight sees Paris's sky paler than the raw scattering model has it. */
const paleSky = (sky: { material: THREE.ShaderMaterial } | null) => {
  if (!sky) return;
  sky.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <tonemapping_fragment>", "gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.5 );\n#include <tonemapping_fragment>");
  };
  sky.material.needsUpdate = true;
};

function World({ speed, sound, effects, onReady }: { speed:number; sound:Soundscape|null; effects:boolean; onReady: () => void }) {
  const lingotGeometry = useLingotGeometry();
  const gold = useGoldMaterial();
  const obj = useOptionalRobot();
  const sim = useMemo(() => {
    const next = createSim(Math.random,obj ? robotRigProfiles.get(obj) ?? RIG : RIG);
    // Think about the next bar a few milliseconds per frame, never in one long stall.
    next.planBudget = PLAN_BUDGET_MS;
    return next;
  }, [obj]);
  const [lit, setLit] = useState(false);
  const street = useRef<THREE.Group>(null), movers = useRef<THREE.Group>(null), hall = useRef<THREE.Group>(null);
  const { camera, size } = useThree();
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.fov = size.width < 600 ? 62 : 50;
    camera.updateProjectionMatrix();
  }, [camera, size.width]);
  const sun = useMemo(() => {
    const light = new THREE.DirectionalLight("#ffedd2", 5.2);
    light.position.copy(SUN).multiplyScalar(30);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(QUALITY.shadow[START]!);
    light.shadow.autoUpdate = false; // ShadowPacer decides when
    Object.assign(light.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 5, far: 70 });
    light.shadow.bias = -.00015;
    light.shadow.normalBias = .03;
    light.shadow.radius = 3;
    return light;
  }, []);
  return (
    <>
      <fog attach="fog" args={["#cdd5dc", 45, 260]} />
      <Sky distance={4500} sunPosition={SUN.toArray()} turbidity={5.5} rayleigh={1.1} mieCoefficient={.004} mieDirectionalG={.82} ref={paleSky} />
      <DaylightChain street={street} hall={hall} movers={movers} size={START ? 512 : 256} onReady={() => setLit(true)} />
      <Settled sim={sim} done={lit && obj !== undefined} onReady={onReady} />
      <ShadowPacer />
      <primitive object={sun} />
      <primitive object={sun.target} />
      {/* Bounce from the sunlit slab and walls inside the hall. */}
      <hemisphereLight args={["#f6efe4", "#b9ab98", .1]} />
      <group ref={street}><ParisStreet /></group>
      <group ref={hall}>
        <GalleryRoom />
        <Suspense fallback={null}>
          <SupplyCables />
          <GoldStock material={gold} />
        </Suspense>
      </group>
      <Suspense fallback={null}>
        <group ref={movers}>
          <Robot sim={sim} obj={obj ?? null} />
          <Bars sim={sim} geometry={lingotGeometry} material={gold} />
        </group>
        <Stepper sim={sim} geometry={lingotGeometry} robot={obj ?? null} speed={speed} sound={sound} />
      </Suspense>

      <OrbitControls
        makeDefault
        target={[0.8, 0.8, 0.25]} enableDamping dampingFactor={0.08}
        // Stay inside the hall: its walls are 7 m from the centre.
        minDistance={0.6} maxDistance={5.8} maxPolarAngle={Math.PI / 2 - 0.03}
        autoRotate autoRotateSpeed={0.35}
      />
      {/* Edges are smoothed twice: 4x multisampling on the geometry, then SMAA on what is left
          (glints and shadow lines) after tone mapping, where they are as bright as they will look. */}
      {effects ? (
        <EffectComposer key="full" multisampling={4} enableNormalPass={false}>
          <N8AO ref={opaqueOnly} aoRadius={0.55} distanceFalloff={0.6} intensity={3.6} halfRes={START < 2} depthAwareUpsampling quality="medium" />
          <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.3} intensity={0.3} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.3} darkness={0.4} />
          <SMAA preset={SMAAPreset.HIGH} />
        </EffectComposer>
      ) : (
        // Lightest chain: no ambient occlusion or bloom, but never without smooth edges.
        <EffectComposer key="lite" multisampling={4} enableNormalPass={false}>
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
        </EffectComposer>
      )}
    </>
  );
}

const SPEEDS = [1, 2, 3, 4] as const;

function SpeedControl({ speed, onChange }: { speed:number; onChange:(speed:number) => void }) {
  return (
    <div role="radiogroup" aria-label="Playback speed"
      className="flex gap-1 rounded-full border border-gold/30 bg-neutral-950/75 p-1 text-xs shadow-sm backdrop-blur">
      {SPEEDS.map((value) => (
        <button key={value} type="button" role="radio" aria-checked={speed === value} onClick={() => onChange(value)}
          className={`min-w-10 rounded-full px-3 py-1.5 font-medium tabular-nums transition-colors ${
            speed === value ? "bg-gold text-neutral-950" : "text-gold/75 hover:text-gold"}`}>
          {value}x
        </button>
      ))}
    </div>
  );
}

function SoundButton({ on, onToggle }: { on:boolean; onToggle:() => void }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button type="button" aria-pressed={on} aria-label="Sound" title={on ? "Turn sound off" : "Turn sound on"} onClick={onToggle}
      className={`flex items-center gap-1.5 rounded-full border border-gold/30 px-3 text-xs font-medium shadow-sm backdrop-blur transition-colors ${
        on ? "bg-gold text-neutral-950" : "bg-neutral-950/75 text-gold/75 hover:text-gold"}`}>
      <Icon aria-hidden className="size-4" />Sound
    </button>
  );
}

export default function GrowthScene({ onReady }: { onReady: () => void }) {
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState<Quality>(START);
  const [effects, setEffects] = useState(START > 0), [watching, setWatching] = useState(false);
  // Silent until asked: browsers allow sound only after a click, and a gallery visitor expects as much.
  const player = useRef<Soundscape | null>(null), [sound, setSound] = useState<Soundscape | null>(null);
  const toggleSound = () => {
    if (sound) { sound.stop(); setSound(null); return; }
    player.current ??= createSoundscape();
    player.current?.start();
    setSound(player.current);
  };
  useEffect(() => () => { player.current?.close(); player.current = null; }, []);
  const reveal = useCallback(() => { onReady(); setWatching(true); }, [onReady]);
  return (
    <div id="growth" className="relative h-full w-full">
      <Canvas
        shadows="percentage"
        dpr={QUALITY.dpr[quality] ?? 1}
        camera={{ position: [4.3, 2.3, 3.9], fov: 50, near: 0.05, far: 600 }}
        // Tone mapping happens once, in the post-processing chain.
        gl={{ antialias: false, toneMapping: THREE.NoToneMapping, toneMappingExposure: EXPOSURE, powerPreference: "high-performance", stencil: false }}
        // Asking the driver for shader reports makes the page wait for every shader in turn.
        onCreated={({ gl }) => { gl.debug.checkShaderErrors = import.meta.env.DEV; }}
      >
        {/* Loading is slow on any machine, so speed is judged only once the scene is on show. Only
            sharpness adapts; ambient occlusion and bloom go as a last resort, and then for good. */}
        {watching && <PerformanceMonitor
          bounds={() => [40, 58]} flipflops={4}
          onDecline={() => { if (quality) setQuality(q => Math.max(0, q - 1) as Quality); else setEffects(false); }}
          onIncline={() => setQuality(q => Math.min(START, q + 1) as Quality)}
        />}
        <World speed={speed} sound={sound} effects={effects} onReady={reveal} />
      </Canvas>
      <div className="absolute bottom-4 right-4 flex items-stretch gap-2">
        <SoundButton on={sound !== null} onToggle={toggleSound} />
        <SpeedControl speed={speed} onChange={setSpeed} />
      </div>
    </div>
  );
}

