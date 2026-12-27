/**
 * Bakes `src/assets/tour-moments.json`: the moments of the cycle that the cinematic tour cuts
 * between (see `src/lib/tour-timeline.ts`). Everything comes from one simulated cycle, sped up:
 * the tower is built once, then taken apart with several random seeds, in parallel. Left to itself
 * the robot is careful, and most falls take only the top rows; for the film it grows greedy after a
 * few bars and pulls low ones only, until the tower goes. The physics is the usual one. A fall is
 * kept if it brings most of the tower down, and does so again from its saved moment at any frame rate.
 *
 *   bun scripts/bake-tour-moments.ts        (about ten minutes)
 *
 * Re-run it when the choreography or the physics changes, then look at every shot again.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { createDynamics } from "../src/lib/growth-physics";
import { barAxes, createSim, eligibleBars, planRemoval, stepSim, type Sim } from "../src/lib/growth-sim";
import { playMoment, takeMoment, type Moment } from "../src/lib/tour-moments";
import type { MomentName } from "../src/lib/tour-timeline";

const STEP = 1 / 60, FEWEST_FALLEN = 45, SEEDS = 12, LOW = 14;
/** Bars standing in the second tower when the film leaves it. */
const REBUILT = 30;
const seeded = (seed: number) => { let r = seed; return () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; }; };
async function newSim(seed: number): Promise<Sim> {
  const random = seeded(seed); for (let i = 0; i < seed; i++) random();
  const s = createSim(random); s.physics = await createDynamics(); return s;
}
/** Remembers the last stretch of work, so a moment can be taken some robot-seconds before what just happened. */
class Tape {
  private kept: { at: number; moment: Moment }[] = [];
  private clock = 0; private last = 0; private step = 0;
  record(s: Sim) {
    // The robot's own clock restarts with every bar; this one runs on.
    this.clock += s.phaseT > this.last ? s.phaseT - this.last : STEP; this.last = s.phaseT;
    if (this.step++ % 4 === 0) this.kept.push({ at: this.clock, moment: takeMoment(s) });
    while (this.kept.length && this.kept[0]!.at < this.clock - 12) this.kept.shift();
  }
  before(seconds: number): Moment { return (this.kept.findLast(k => k.at <= this.clock - seconds) ?? this.kept[0])!.moment; }
}
type Moments = Partial<Record<MomentName, Moment>>;

/** The bar whose grip is filmed, by how many stand already. */
const GRIPPED = 3;
/** The construction: once, the same every time. */
async function build(): Promise<{ moments: Moments; finished: Moment }> {
  const s = await newSim(7), tape = new Tape(), moments: Moments = {};
  /** Bars whose laying is filmed, and how long before the hand lets go the shot starts. */
  const filmed: Record<number, [MomentName, number]> = { 8: ["place", 4], 56: ["rise", 5], 95: ["summit", 9] };
  let released = false, carrying = false;
  while (s.phase !== "remove") {
    stepSim(s, STEP, 3);
    if (s.phase === "collapse") throw new Error("The tower fell while it was being built");
    // Before a single bar is laid: the pile as it fell.
    if (s.phase === "build" && s.placed === 0 && s.active >= 0) moments.chaos ??= takeMoment(s);
    if (s.placed === GRIPPED && !moments.grip) { tape.record(s); if (s.carry && !carrying) moments.grip = tape.before(2.2); }
    carrying = s.carry;
    const shot = filmed[s.placed];
    if (shot) tape.record(s);
    // A bar being turned over is let go too, but on the floor.
    const now = s.active >= 0 && s.released && !s.source?.turn;
    if (now && !released && shot) moments[shot[0]] = tape.before(shot[1]);
    released = now;
  }
  // A bar pulled out in close-up must show its stamp.
  const wrong = s.bars.flatMap((b, i) => b.inTower && barAxes(b).H[1] < .9 ? [i] : []);
  if (wrong.length) throw new Error(`Bars not stamp up in the tower: ${wrong.join(", ")}`);
  return { moments, finished: takeMoment(s) };
}

/**
 * Does this moment bring the tower down within a shot, however often the page draws? The tower's
 * height is what the eye judges, so the bars that come down are counted. Returns the slowest fall.
 */
async function fallsAlways(moment: Moment): Promise<number> {
  const waits: number[] = [], counts: number[] = [];
  for (const frame of [1 / 60, 1 / 30, 1 / 50, 1 / 120, 0]) {
    const s = await newSim(1), jitter = seeded(5); playMoment(s, moment);
    const before = s.bars.map(b => b.p[1]), down = () => s.bars.filter((b, i) => before[i]! - b.p[1] > .08).length;
    let t = 0;
    while (s.phase === "remove" && t < 7) { const dt = frame || 1 / 75 + jitter() / 60; stepSim(s, dt, 1); t += dt; }
    waits.push(s.phase === "collapse" ? t : Infinity);
    for (let u = 0; u < 2.5; u += STEP) stepSim(s, STEP, 1);
    counts.push(down());
  }
  console.log(`    falls after ${waits.map(t => t.toFixed(1)).join(", ")} s, bars down ${counts.join(", ")}`);
  return Math.min(...counts) >= FEWEST_FALLEN * .8 ? Math.max(...waits) : Infinity;
}

/** One deconstruction. Resolves to its moments if it can end in a fall worth filming. */
async function takeApart(seed: number, finished: Moment): Promise<{ moments: Moments; fell: number } | null> {
  const s = await newSim(seed), moments: Moments = {}, tape = new Tape();
  playMoment(s, finished);
  let was = -1, removals = 0, filming = false, carrying = false, pushing = false;
  for (;;) {
    stepSim(s, STEP, 3); tape.record(s);
    if (s.phase !== "remove") { console.log(`  seed ${seed}: fell too early, after ${removals}`); return null; }
    if (filming && s.pushing && !pushing) moments.push = tape.before(3);
    if (filming && s.carry && !carrying) moments.pull = tape.before(2.5);
    pushing = s.pushing; carrying = s.carry;
    if (s.active === was) continue;
    was = s.active;
    if (was >= 0) { const layer = s.bars[was]!.layer; filming = ++removals > 2 && layer >= 15 && layer <= 22 && !moments.pull; }
    else if (moments.push && moments.pull) break;
  }
  // Now it grows greedy, low down, where the whole tower leans on every bar.
  for (let taken = 1; ; taken++) {
    const low = eligibleBars(s).filter(i => s.bars[i]!.layer <= LOW).sort(() => s.random() - .5);
    for (const bar of low) { for (const plan = planRemoval(s, bar); !plan.next().done;); if (s.active === bar) break; }
    if (s.active < 0) { console.log(`  seed ${seed}: no low bar left in reach after ${taken}`); return null; }
    const height = s.bars.map(b => b.p[1]);
    while (s.phase === "remove" && s.active >= 0) { stepSim(s, STEP, 3); if (s.phase === "remove") tape.record(s); }
    for (let t = 0; t < 1.5; t += STEP) if (s.phase === "remove") { s.phaseT = 0; stepSim(s, STEP, 1); }
    if (s.phase === "remove") continue;
    const starts = [4.5, 3, 6].map(seconds => tape.before(seconds));
    for (let t = 0; t < 2.5; t += STEP) stepSim(s, STEP, 1);
    const fell = s.bars.filter((b, i) => height[i]! - b.p[1] > .08).length;
    console.log(`  seed ${seed}: ${fell} bars down with the ${taken}th`);
    if (fell < FEWEST_FALLEN) return null;
    for (const fall of starts) {
      if (!Number.isFinite(await fallsAlways(fall))) continue;
      // Play it out, whatever still stands included, to the first bar of the next tower.
      playMoment(s, fall);
      for (let t = 0; t < 600 && (s.phase !== "build" || s.active < 0); t += STEP) stepSim(s, STEP, 4);
      if (s.phase !== "build") return null;
      const again = takeMoment(s);
      for (let t = 0; t < 3000 && s.phase === "build" && (s.placed < REBUILT || s.active < 0); t += STEP) stepSim(s, STEP, 4);
      if (s.phase === "build" && s.placed === REBUILT) return { moments: { ...moments, fall, again, rebuilt: takeMoment(s) }, fell };
    }
    return null;
  }
}

const [mode, seedArg, file] = process.argv.slice(2);
if (mode === "--take-apart") {
  const result = await takeApart(Number(seedArg), JSON.parse(readFileSync(file!, "utf8")) as Moment);
  if (result) writeFileSync(`${file}.${seedArg}`, JSON.stringify(result));
  process.exit(result ? 0 : 1);
}
const work = join(mkdtempSync(join(tmpdir(), "tour-")), "finished.json");
console.log("Building the tower…");
const built = await build();
writeFileSync(work, JSON.stringify(built.finished));
writeFileSync(`${work}.built`, JSON.stringify(built.moments));
console.log("Taking it apart…");
const width = Math.max(1, availableParallelism() - 1);
let best: { moments: Moments; fell: number } | undefined;
for (let seed = 1; seed <= SEEDS && !best; seed += width) {
  const batch = Array.from({ length: width }, (_, i) => seed + i);
  const codes = await Promise.all(batch.map(n => Bun.spawn(["bun", import.meta.path, "--take-apart", String(n), work], { stdout: "inherit", stderr: "inherit" }).exited));
  for (const [i, n] of batch.entries()) if (codes[i] === 0) {
    const result = JSON.parse(readFileSync(`${work}.${n}`, "utf8")) as { moments: Moments; fell: number };
    if (!best || result.fell > best.fell) best = result;
  }
}
if (!best) throw new Error("No fall worth filming: try more seeds");
writeFileSync(new URL("../src/assets/tour-moments.json", import.meta.url), JSON.stringify({ ...built.moments, ...best.moments }));
console.log(`Done: a fall of ${best.fell} bars.`);
