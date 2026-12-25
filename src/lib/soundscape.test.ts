import { describe, expect, it } from 'vitest';
import { BAR, createSim, type Impact } from './growth-sim';
import { createDynamics } from './growth-physics';
import { blowTone, motorTone, strike } from './soundscape';

const parked = async () => {
  const s = createSim(), hits: Impact[] = [];
  s.physics = await createDynamics(); s.onImpact = hit => hits.push(hit);
  s.bars.forEach((b, i) => { b.p = [3 + (i % 8) * .3, BAR.H / 2, -3 + Math.floor(i / 8) * .3]; b.yaw = 0; b.q = { x: 0, y: 0, z: 0, w: 1 }; });
  return { s, hits, run: (n: number) => { for (let i = 0; i < n; i++) s.physics!.step(s, 1 / 60); } };
};

describe('blows heard from the physics', () => {
  it('says nothing about bars at rest', async () => {
    const { s, hits, run } = await parked();
    s.physics!.reset(); run(120);
    expect(hits).toHaveLength(0);
  });
  it('hears a bar land on the floor at about its falling speed, and not while it falls', async () => {
    const { s, hits, run } = await parked();
    s.bars[0]!.p = [0, 1 + BAR.H / 2, 1.8]; s.physics!.reset();
    run(25); expect(hits).toHaveLength(0);
    run(60);
    expect(hits[0]!.on).toBe('floor');
    expect(hits[0]!.speed).toBeGreaterThan(3.5); expect(hits[0]!.speed).toBeLessThan(7);
    const count = hits.length; run(120);
    expect(hits.length).toBeLessThan(count + 3);
  });
  it('tells gold on gold from gold on cement', async () => {
    const { s, hits, run } = await parked();
    s.bars[0]!.p = [0, BAR.H / 2, 1.8]; s.bars[1]!.p = [0, .6, 1.8]; s.physics!.reset(); run(60);
    expect(hits[0]!.on).toBe('bar');
  });
});

describe('voices', () => {
  it('keeps a still motor silent and raises pitch and level with speed', () => {
    for (let axis = 0; axis < 6; axis++) {
      expect(motorTone(axis, 0).level).toBe(0);
      const slow = motorTone(axis, -.2), fast = motorTone(axis, 1.5);
      expect(fast.pitch).toBeGreaterThan(slow.pitch); expect(fast.level).toBeGreaterThan(slow.level);
      expect(motorTone(axis, 100).pitch).toBeLessThan(1600);
    }
  });
  it('makes harder blows louder and brighter, never past full scale', () => {
    expect(blowTone(4).gain).toBeGreaterThan(5 * blowTone(.5).gain);
    expect(blowTone(3).cutoff).toBeGreaterThan(blowTone(.3).cutoff);
    expect(blowTone(50).gain).toBe(1);
    const wave = strike([[1480, 1, .1]], 8000, 1, .01);
    expect(Math.max(...wave.map(Math.abs))).toBeCloseTo(1, 5); expect(Math.abs(wave[wave.length - 1]!)).toBeLessThan(.001);
  });
});
