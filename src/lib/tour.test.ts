import { describe, expect, it } from "vitest";
import moments from "@/assets/tour-moments.json";
import { createDynamics } from "./growth-physics";
import { createSim, stepSim } from "./growth-sim";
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
    expect(TOUR_LENGTH).toBeGreaterThan(55); expect(TOUR_LENGTH).toBeLessThan(65);
    expect(SHOTS.map(x => x.moment)).toEqual([...MOMENTS]);
    expect(Object.keys(BAKED).sort()).toEqual([...MOMENTS].sort());
    SHOTS.forEach((_, i) => expect(shotAt(shotStart(i) + .01).index).toBe(i));
    expect(shotAt(TOUR_LENGTH + 1).index).toBe(0);
    for (const shot of SHOTS) for (const { at } of shot.events ?? []) expect(at).toBeLessThan(shot.duration);
  });
  it("keeps the camera in the hall, off the robot, and never jerks it", () => {
    for (const shot of SHOTS) {
      let last: ReturnType<typeof cameraAt> | undefined;
      for (let t = 0; t <= shot.duration; t += 1 / 30) {
        const view = cameraAt(shot, t, 16 / 9), [x, y, z] = view.position;
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(6.6); expect(y).toBeGreaterThan(.1);
        expect(Math.hypot(x, z)).toBeGreaterThan(2.1);
        if (last) expect(Math.hypot(...view.position.map((v, i) => v - last!.position[i]!)) * 30).toBeLessThan(1);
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
    expect(SHOTS.filter(x => x.opens === "black").map(x => x.moment)).toEqual(["gather", "push", "fall", "again"]);
  });
  it("clicks leave the page at the speed the next shot starts with", () => {
    let speed = SHOTS[0]!.speed as number;
    for (const shot of SHOTS) {
      expect(shot.speed).toBe(speed);
      for (const { event } of shot.events ?? []) if (event.type === "speed") speed = event.value;
    }
    expect(speed).toBe(SHOTS[0]!.speed);
  });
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
});
