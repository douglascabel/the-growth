import { placement, type Bar, type Quat, type Sim, type Vec } from "./growth-sim";

/**
 * A moment of the installation's cycle, as plain data: every bar's pose and the robot's place in
 * its own choreography. The tour cuts between moments baked by `scripts/bake-tour-moments.ts`;
 * from each one the live simulation, physics included, simply carries on.
 */
export type Moment = {
  /** Per bar: position, orientation, then layer and slot in the tower (-1: loose). */
  bars: number[][];
  /** Righting attempts, by bar index, where there were any. */
  rights: Record<number, number>;
  sim: Record<string, unknown>;
};

/** Belongs to the running page, not to the moment. */
const LIVE = new Set(["physics", "random", "rig", "planBudget", "planner", "plan", "bars", "releaseKick", "removalScores", "recoveryHistory"]);
const round = (n: number, digits: number) => { const k = 10 ** digits; return Math.round(n * k) / k; };

export function takeMoment(s: Sim): Moment {
  const rights: Moment["rights"] = {};
  const bars = s.bars.map((b, i) => {
    if (b.rights) rights[i] = b.rights;
    const q: Quat = b.q ?? { x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) };
    return [...b.p.map(n => round(n, 5)), ...[q.x, q.y, q.z, q.w].map(n => round(n, 6)), b.inTower ? b.layer : -1, b.inTower ? b.slot : -1];
  });
  const sim = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(s).filter(([key]) => !LIVE.has(key))),
    (_, value) => typeof value === "number" ? round(value, 6) : value)) as Moment["sim"];
  return { bars, rights, sim };
}

/** Put the running simulation in this moment. */
export function playMoment(s: Sim, moment: Moment) {
  const sim = structuredClone(moment.sim);
  // Whatever the moment does not mention (a held bar's source, say) must not linger from before.
  for (const key of Object.keys(s)) if (!LIVE.has(key) && !(key in sim)) Reflect.deleteProperty(s, key);
  delete s.planner; delete s.releaseKick;
  Object.assign(s, sim);
  s.plan = moment.bars.map((_, i) => placement(i, s.tower)); s.recoveryHistory = [];
  s.bars = moment.bars.map((v, i): Bar => {
    const [px = 0, py = 0, pz = 0, x = 0, y = 0, z = 0, w = 1, layer = -1, slot = -1] = v, p: Vec = [px, py, pz];
    // Heading of the bar's length axis, for the bars that lie flat enough to have one.
    const yaw = Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z));
    return { p, q: { x, y, z, w }, yaw, pitch: 0, roll: 0, visible: true, layer, slot, inTower: layer >= 0, ...(moment.rights[i] ? { rights: moment.rights[i] } : {}) };
  });
  s.physics?.reset();
}
