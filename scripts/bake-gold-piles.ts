/**
 * Strews the hall's idle gold with real physics and stores where every bar came to rest, so the live
 * scene draws it without simulating it: uneven heaps poured round the walls, and strays between
 * them. Bars buried out of sight are left out. Takes a few minutes. Run: bun scripts/bake-gold-piles.ts
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';
import { BAR, BAR_FRICTION, BAR_MASS, BAR_TOP, CONCRETE_FRICTION } from '../src/lib/growth-sim';
import { STOCK_CLEAR } from '../src/lib/gold-stock';
await RAPIER.init();
let seed = 90217;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(rand() * Math.PI * 2);
const hull = new Float32Array([1, -1].flatMap(y => [1, -1].flatMap(x => [1, -1].flatMap(z => {
  const s = y > 0 ? BAR_TOP : BAR; return [x * s.L / 2, y * BAR.H / 2, z * s.W / 2];
}))));
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 240; world.numSolverIterations = 12;
world.integrationParameters.lengthUnit = .1; world.integrationParameters.contact_natural_frequency = 200;
world.createCollider(RAPIER.ColliderDesc.cuboid(9, .5, 9).setTranslation(0, -.5, 0).setFriction(CONCRETE_FRICTION));
for (const s of [-1, 1]) { world.createCollider(RAPIER.ColliderDesc.cuboid(.2, 3, 9).setTranslation(s * 7.1, 3, 0)); world.createCollider(RAPIER.ColliderDesc.cuboid(9, 3, .2).setTranslation(0, 3, s * 7.1)); }
const bodies: RAPIER.RigidBody[] = [];
function drop(x: number, y: number, z: number) {
  const v = [rand() - .5, rand() - .5, rand() - .5, rand() - .5], n = Math.hypot(...v) || 1;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: v[0]! / n, y: v[1]! / n, z: v[2]! / n, w: v[3]! / n })
    .setLinvel((rand() - .5) * 1.2, 0, (rand() - .5) * 1.2).setCcdEnabled(true).setSoftCcdPrediction(.02).setAngularDamping(.4));
  world.createCollider(RAPIER.ColliderDesc.convexHull(hull)!.setMass(BAR_MASS).setFriction(BAR_FRICTION).setRestitution(.02), body);
  bodies.push(body);
}
/** Heaps: centre, bars, and how far they spread along and across a random direction. No two alike. */
const heaps = ([
  [-4.8, -4.6, 480, .62, .4], [-1.5, -5.5, 150, .5, .22], [2.4, -5.0, 330, .6, .3], [5.3, -3.7, 230, .34, .3], [5.5, .4, 120, .42, .2],
  [4.7, 4.4, 300, .5, .36], [-5.5, -1.2, 180, .5, .24], [-4.6, 3.8, 340, .62, .34], [2.3, 6.0, 80, .4, .2], [4.1, -5.9, 70, .3, .22], [-5.9, 1.4, 50, .3, .2],
] as const).map(([x, z, n, a, b]) => ({ x, z, n, a, b, turn: rand() * Math.PI, left: n as number }));
const total = Math.max(...heaps.map(h => h.n));
for (let i = 0; i < total; i++) {
  for (const h of heaps) {
    if (h.left <= 0 || rand() > h.n / total * 1.02) continue;
    // The pouring point wanders along the heap and closes in as it grows.
    const k = 1 - .5 * i / total, u = Math.max(-2.2, Math.min(2.2, gauss())) * h.a * k * .62, v = Math.max(-2.2, Math.min(2.2, gauss())) * h.b * k * .62;
    drop(h.x + Math.cos(h.turn) * u - Math.sin(h.turn) * v, .25 + .5 * i / total * Math.sqrt(h.n / total) + rand() * .1, h.z + Math.sin(h.turn) * u + Math.cos(h.turn) * v);
    h.left--;
  }
  for (let k = 0; k < 12; k++) world.step();
}
for (let i = 0; i < 280;) {
  // Strays, thicker towards the heaps.
  const near = heaps[Math.floor(rand() * heaps.length)]!, loose = rand() > .6;
  const x = loose ? (rand() - .5) * 13 : near.x + gauss() * .95, z = loose ? (rand() - .5) * 13 : near.z + gauss() * .95;
  if (!STOCK_CLEAR(x, z, .45)) continue;
  drop(x, 1 + rand() * .3, z); i++;
  for (let k = 0; k < 4; k++) world.step();
}
for (let i = 0; i < 1400; i++) world.step();
const speed = Math.max(...bodies.map(b => { const v = b.linvel(); return Math.hypot(v.x, v.y, v.z); }));
/** Can anyone standing in the hall see some of this bar? */
const views = Array.from({ length: 60 }, (_, i) => { const y = (i + .5) / 60, r = Math.sqrt(1 - y * y), a = i * 2.39996; return { x: Math.cos(a) * r, y, z: Math.sin(a) * r }; });
function seen(body: RAPIER.RigidBody) {
  const p = body.translation(), q = body.rotation(), own = body.collider(0);
  for (const x of [-1, 0, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const s = y > 0 ? BAR_TOP : BAR, v = [x * s.L / 2 * .97, y * BAR.H / 2 * .97, z * s.W / 2 * .97] as const;
    const t = [2 * (q.y * v[2] - q.z * v[1]), 2 * (q.z * v[0] - q.x * v[2]), 2 * (q.x * v[1] - q.y * v[0])] as const;
    const o = { x: p.x + v[0] + q.w * t[0] + q.y * t[2] - q.z * t[1], y: p.y + v[1] + q.w * t[1] + q.z * t[0] - q.x * t[2], z: p.z + v[2] + q.w * t[2] + q.x * t[1] - q.y * t[0] };
    for (const d of views) if (!world.castRay(new RAPIER.Ray(o, d), 2, true, undefined, undefined, own)) return true;
  }
  return false;
}
world.step();
const kept = bodies.filter(seen), low = bodies.filter(b => { const p = b.translation(); return !STOCK_CLEAR(p.x, p.z, 0); });
const rows = kept.filter(b => !low.includes(b)).map(b => { const p = b.translation(), q = b.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w].map(v => Math.round(v * 1e3)); });
console.log('dropped', bodies.length, 'seen', kept.length, 'strayed', low.length, 'kept', rows.length, 'top', Math.max(...rows.map(r => r[1]!)), 'mm, speed', speed.toFixed(4));
writeFileSync('src/lib/gold-piles.json', JSON.stringify(rows.flat()));
