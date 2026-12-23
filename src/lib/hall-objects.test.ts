import { describe, expect, it } from 'vitest';
import { BAR, RIG, canReach, createSim, qRot, type Vec } from './growth-sim';
import { createDynamics } from './growth-physics';
import { GOLD_STOCK } from './gold-stock';
import { CABLE_LINKS, cableDistance } from './supply-cables';

describe('supply cables', () => {
  it('carry the bars that fall on them instead of letting them through', async () => {
    const s = createSim();
    s.physics = await createDynamics();
    // Half the bars dropped along the cables, across and along them; the rest parked well away.
    s.bars.forEach((b, i) => {
      const link = CABLE_LINKS[2 + (i * 3) % 40]!, over = i < 24;
      b.p = over ? [link.a[0], .25 + (i % 3) * .12, link.a[2]] : [3 + (i % 8) * .2, BAR.H / 2, -3 + Math.floor(i / 8) * .2];
      b.yaw = i * .7; b.q = { x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) };
    });
    s.physics.reset();
    for (let i = 0; i < 240; i++) s.physics.step(s, 1 / 60);
    let touching = 0;
    for (const b of s.bars) for (const { a, b: end, r } of CABLE_LINKS) for (let t = 0; t <= 1; t += .1) {
      // The cable's centre line, seen from the bar: how deep inside the box is it?
      const p: Vec = [a[0] + (end[0] - a[0]) * t - b.p[0], a[1] + (end[1] - a[1]) * t - b.p[1], a[2] + (end[2] - a[2]) * t - b.p[2]];
      const q = qRot({ x: -b.q!.x, y: -b.q!.y, z: -b.q!.z, w: b.q!.w }, p);
      const outside = Math.hypot(Math.max(0, Math.abs(q[0]) - BAR.L / 2), Math.max(0, Math.abs(q[1]) - BAR.H / 2), Math.max(0, Math.abs(q[2]) - BAR.W / 2));
      // The box is a little fuller than the tapered bar, so allow for its flanks.
      expect(outside).toBeGreaterThan(r - .0085);
      if (outside < r + .002) touching++;
    }
    expect(touching).toBeGreaterThan(0);
  }, 30_000);
  it('stop bars being turned over on top of them', () => {
    expect(cableDistance(.02, 1.25)).toBeLessThan(0);
    expect(cableDistance(1.1, 0)).toBeGreaterThan(.9);
  });
});

describe('idle gold', () => {
  const placed = GOLD_STOCK.map(lot => lot.bars.map((b): Vec => {
    const c = Math.cos(lot.yaw), k = Math.sin(lot.yaw);
    return [lot.at[0] + b.p[0] * c + b.p[2] * k, b.p[1], lot.at[1] + b.p[2] * c - b.p[0] * k];
  }));
  it('stands out of the robot\'s reach, inside the hall and clear of the cables', () => {
    for (const p of placed.flat()) {
      expect(canReach(p, RIG)).toBe(false);
      expect(Math.hypot(p[0], p[2])).toBeGreaterThan(4);
      expect(Math.max(Math.abs(p[0]), Math.abs(p[2]))).toBeLessThan(6.85);
      expect(cableDistance(p[0], p[2])).toBeGreaterThan(1);
      expect(p[1]).toBeGreaterThan(BAR.H / 2 - .003);
    }
  });
  it('keeps its lots apart', () => {
    placed.forEach((lot, i) => placed.slice(i + 1).forEach(other => {
      for (const p of lot) for (const q of other) if (Math.hypot(p[0] - q[0], p[2] - q[2]) < BAR.L) throw new Error(`Lots overlap at ${p}`);
    }));
  });
});
