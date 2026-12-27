import RAPIER from "@dimforge/rapier3d-compat";
import { describe, expect, it } from "vitest";
import moments from "@/assets/tour-moments.json";
import { createDynamics } from "./growth-physics";
import { BAR_CONTACT, barAxes, createSim, linkPose, stepSim, type Link } from "./growth-sim";
import shape from "./robot-shape.json";
import { playMoment, takeMoment, type Moment } from "./tour-moments";
import { MOMENTS, SHOTS, TOUR_LENGTH, blackAt, cameraAt, shotAt, shotStart } from "./tour-timeline";

const BAKED = moments as unknown as Record<string, Moment>;
/** Plays a shot as the page does, clicks included. */
async function play(name: string, frame = 1 / 60) {
  const shot = SHOTS.find(x => x.moment === name)!, s = createSim(() => .4); s.physics = await createDynamics();
  playMoment(s, BAKED[name]!);
  const start = takeMoment(s), seen = { phases: new Set<string>(), pushed: false, carried: false, dropped: false };
  let speed: number = shot.speed;
  for (let t = 0; t < shot.duration; t += frame) {
    for (const { at, event } of shot.events ?? []) if (event.type === "speed" && t >= at) speed = event.value;
    stepSim(s, frame, speed); seen.phases.add(s.phase);
    seen.pushed ||= s.pushing; seen.dropped ||= seen.carried && !s.carry; seen.carried ||= s.carry;
  }
  return { s, start, seen };
}

describe("the cinematic tour", () => {
  it("lasts about a minute and tells the whole cycle in order", () => {
    expect(TOUR_LENGTH).toBeGreaterThan(60); expect(TOUR_LENGTH).toBeLessThan(75);
    expect(SHOTS.map(x => x.moment)).toEqual([...MOMENTS]);
    expect(Object.keys(BAKED).sort()).toEqual([...MOMENTS].sort());
    SHOTS.forEach((_, i) => expect(shotAt(shotStart(i) + .01).index).toBe(i));
    expect(shotAt(TOUR_LENGTH + 1).index).toBe(0);
    for (const shot of SHOTS) for (const { at } of shot.events ?? []) expect(at).toBeLessThan(shot.duration);
  });
  it("keeps the camera in the hall, off the robot, and never jerks it", () => {
    for (const shot of SHOTS) {
      let last: ReturnType<typeof cameraAt> | undefined, gaze: number[] = [], pace = 0;
      for (let t = 0; t <= shot.duration; t += 1 / 30) {
        const view = cameraAt(shot, t, 16 / 9), [x, y, z] = view.position;
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(6.6); expect(y).toBeGreaterThan(.1); expect(y).toBeLessThan(3.6);
        expect(Math.hypot(x, z)).toBeGreaterThan(2.1);
        // A brisk flight, but the view never whips round, nor changes pace from one frame to the next.
        const speed = last ? Math.hypot(...view.position.map((v, i) => v - last!.position[i]!)) * 30 : 0;
        expect(speed).toBeLessThan(4);
        const look = view.target.map((v, i) => v - view.position[i]!), n = Math.hypot(...look), now = look.map(v => v / n);
        if (gaze.length) expect(Math.acos(Math.min(1, now.reduce((sum, v, i) => sum + v * gaze[i]!, 0))) * 30 * 180 / Math.PI).toBeLessThan(75);
        if (pace > 0) expect(Math.abs(speed - pace)).toBeLessThan(.12);
        gaze = now; pace = speed;
        last = view;
      }
    }
  });
  it("ends each loop where the next one begins", () => {
    const first = SHOTS[0]!, last = SHOTS.at(-1)!;
    const end = cameraAt(last, last.duration, 1.6), start = cameraAt(first, 0, 1.6);
    for (const axis of [0, 1, 2]) { expect(end.position[axis]).toBeCloseTo(start.position[axis]!, 6); expect(end.target[axis]).toBeCloseTo(start.target[axis]!, 6); }
    expect(end.fov).toBeCloseTo(start.fov, 6);
  });
  it("goes through black between phases and cuts straight inside one", () => {
    SHOTS.forEach((shot, i) => {
      const cut = shotStart(i), black = shot.opens === "black" ? 1 : 0;
      for (const t of [cut - .05, cut + .05]) expect(blackAt(t)).toBe(black);
      expect(blackAt(cut + shot.duration / 2)).toBe(0);
      // Nothing is clicked in the dark.
      for (const { at } of shot.events ?? []) expect(blackAt(cut + at)).toBeLessThan(.3);
    });
    expect(SHOTS.filter(x => x.opens === "black").map(x => x.moment)).toEqual(["chaos", "push", "fall", "again"]);
  });
  it("clicks leave the page at the speed the next shot starts with", () => {
    let speed = SHOTS[0]!.speed as number;
    for (const shot of SHOTS) {
      expect(shot.speed).toBe(speed);
      for (const { event } of shot.events ?? []) if (event.type === "speed") speed = event.value;
    }
    expect(speed).toBe(SHOTS[0]!.speed);
  });
  it("only ever films bars lying stamp up in the tower and in the hand", async () => {
    for (const name of MOMENTS) {
      const { s, start } = await play(name, 10), held = name === "pull" || name === "push" || name === "fall" ? start.sim["active"] as number : -1;
      playMoment(s, BAKED[name]!);
      s.bars.forEach((b, i) => { if (b.inTower || i === held) expect(barAxes(b).H[1]).toBeGreaterThan(.9); });
    }
  }, 60000);
  it("ends on a second tower well under way", async () => {
    expect((await play("again")).start.bars.filter(b => b[7]! >= 0).length).toBe(0);
    expect((await play("rebuilt")).s.bars.filter(b => b.inTower).length).toBeGreaterThanOrEqual(30);
  }, 60000);
  it("closes the jaws on a bar", async () => { expect((await play("grip")).seen.carried).toBe(true); });
  it("saves and restores a moment exactly", async () => {
    const { start } = await play("pull", 10);
    expect(start.bars).toEqual(BAKED["pull"]!.bars);
  });
  it("lays bars while the tower rises", async () => {
    for (const name of ["place", "rise", "summit"]) {
      const { s, start } = await play(name);
      expect(s.bars.filter(b => b.inTower).length).toBeGreaterThan(start.bars.filter(b => b[7]! >= 0).length);
    }
  }, 60000);
  it("pushes a bar out, pulls it free and lets it drop", async () => {
    expect((await play("push")).seen.pushed).toBe(true);
    const { seen } = await play("pull"); expect(seen.carried && seen.dropped).toBe(true); expect(seen.phases).toEqual(new Set(["remove"]));
  }, 60000);
  it("brings the tower down on cue at any frame rate", async () => {
    for (const frame of [1 / 60, 1 / 30, 1 / 120]) {
      const { s, start, seen } = await play("fall", frame);
      expect(seen.phases.has("collapse")).toBe(true);
      expect(s.bars.filter((b, i) => start.bars[i]![1]! - b.p[1] > .08).length).toBeGreaterThan(30);
    }
  }, 60000);
  it("lets the falling gold strike the robot, never pass through it", async () => {
    const s = createSim(() => .4), shot = SHOTS.find(x => x.moment === "fall")!; s.physics = await createDynamics();
    playMoment(s, BAKED["fall"]!);
    // The machine's outline in a world of its own, to measure against.
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), bar = world.createCollider(RAPIER.ColliderDesc.cuboid(BAR_CONTACT.L / 2, BAR_CONTACT.H / 2, BAR_CONTACT.W / 2));
    const machine = (Object.keys(shape) as Link[]).flatMap(link => shape[link].map(points => ({ link, piece: world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(points.map(v => v / 1000)))!) })));
    let deepest = 0, touched = 0;
    for (let i = 0; i < shot.duration * 60; i++) {
      stepSim(s, 1 / 60, 1); if (i % 3) continue;
      for (const { link, piece } of machine) { const { p, q } = linkPose(link, s.joints!, s.rig); piece.setTranslation({ x: p[0], y: p[1], z: p[2] }); piece.setRotation(q); }
      s.bars.forEach((b, k) => {
        if (k === s.active) return;
        bar.setTranslation({ x: b.p[0], y: b.p[1], z: b.p[2] }); bar.setRotation(b.q!);
        for (const { piece } of machine) { const gap = bar.contactCollider(piece, .003)?.distance; if (gap !== undefined) { touched++; deepest = Math.max(deepest, -gap); } }
      });
    }
    world.free();
    expect(touched).toBeGreaterThan(0); expect(deepest).toBeLessThan(.012);
  }, 60000);
});
