/**
 * Settles the hall's decorative gold with real physics and stores where every bar came to rest, so
 * the live scene draws it without simulating it. Run: bun scripts/bake-gold-piles.ts
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';
import { BAR, BAR_FRICTION, BAR_MASS, BAR_TOP, CONCRETE_FRICTION } from '../src/lib/growth-sim';
await RAPIER.init();
let seed = 4217;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const hull = new Float32Array([1, -1].flatMap(y => [1, -1].flatMap(x => [1, -1].flatMap(z => {
  const s = y > 0 ? BAR_TOP : BAR; return [x * s.L / 2, y * BAR.H / 2, z * s.W / 2];
}))));
function space() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 240; world.numSolverIterations = 16;
  world.integrationParameters.lengthUnit = .1; world.integrationParameters.contact_natural_frequency = 200;
  world.createCollider(RAPIER.ColliderDesc.cuboid(9, .5, 9).setTranslation(0, -.5, 0).setFriction(CONCRETE_FRICTION));
  const bodies: RAPIER.RigidBody[] = [];
  const add = (p: [number, number, number], q: { x: number; y: number; z: number; w: number }) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(q).setCcdEnabled(true).setSoftCcdPrediction(.02).setAngularDamping(.4));
    world.createCollider(RAPIER.ColliderDesc.convexHull(hull)!.setMass(BAR_MASS).setFriction(BAR_FRICTION).setRestitution(.02), body);
    bodies.push(body); return body;
  };
  return { world, bodies, add };
}
const spin = () => { const v = [rand() - .5, rand() - .5, rand() - .5, rand() - .5], n = Math.hypot(...v); return { x: v[0]! / n, y: v[1]! / n, z: v[2]! / n, w: v[3]! / n }; };
function rest({ world, bodies }: ReturnType<typeof space>) {
  for (let i = 0; i < 1200; i++) world.step();
  const speed = Math.max(...bodies.map(b => { const v = b.linvel(); return Math.hypot(v.x, v.y, v.z); }));
  const out = bodies.map(b => { const p = b.translation(), q = b.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w].map(v => Math.round(v * 1e4) / 1e4); });
  console.log('bars', out.length, 'top', Math.max(...out.map(b => b[1]!)).toFixed(2), 'low', Math.min(...out.map(b => b[1]!)).toFixed(3), 'radius', Math.max(...out.map(b => Math.hypot(b[0]!, b[2]!))).toFixed(2), 'speed', speed.toFixed(4));
  return out;
}
/** Poured: bars tipped out over a slowly wandering point. */
function heap(count: number, spread: number) {
  const s = space();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * spread * (1 - .6 * i / count);
    s.add([Math.cos(a) * r, .22 + .55 * i / count + rand() * .06, Math.sin(a) * r], spin());
    for (let k = 0; k < 16; k++) s.world.step();
  }
  return rest(s);
}
/** An earlier tower, three bars to a layer, that went over sideways. */
function ruin(layers: number) {
  const s = space();
  for (let l = 0; l < layers; l++) for (let i = -1; i <= 1; i++) {
    const yaw = l % 2 ? Math.PI / 2 : 0, o = i * .0635, body = s.add([l % 2 ? o : 0, BAR.H * (l + .5), l % 2 ? 0 : o], { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    if (l > 4) body.setLinvel({ x: .055 * l, y: 0, z: .02 * l }, true);
  }
  return rest(s);
}
writeFileSync('src/lib/gold-piles.json', JSON.stringify({ large: heap(850, .62), small: heap(150, .26), ruin: ruin(26) }));
