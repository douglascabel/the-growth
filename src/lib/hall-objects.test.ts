import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BAR, RIG, canReach, createSim, qRot, type Vec } from './growth-sim';
import { createDynamics } from './growth-physics';
import { GOLD_STOCK, STOCK_CLEAR } from './gold-stock';
import { lightLingotGeometry, lingotGeometry } from './lingot-geometry';
import { mergeStatic } from './merge-static';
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
  it('lies out of the robot\'s reach, inside the hall and clear of the cables and the door', () => {
    expect(GOLD_STOCK.length).toBeGreaterThan(1000);
    for (const { p } of GOLD_STOCK) {
      expect(canReach(p, RIG)).toBe(false);
      expect(STOCK_CLEAR(p[0], p[2], 0)).toBe(true);
      expect(cableDistance(p[0], p[2])).toBeGreaterThan(.3);
      expect(p[1]).toBeGreaterThan(BAR.H / 2 - .004);
    }
  });
  it('surrounds the hall in disorder, with no neat stack anywhere', () => {
    const quarters = [0, 0, 0, 0];
    for (const { p } of GOLD_STOCK) quarters[(p[0] > 0 ? 1 : 0) + (p[2] > 0 ? 2 : 0)]!++;
    expect(Math.min(...quarters)).toBeGreaterThan(100);
    // Bars lie every way: far fewer than half end up flat with the stamp on top.
    expect(GOLD_STOCK.filter(({ q }) => 1 - 2 * (q.x ** 2 + q.z ** 2) > .99).length / GOLD_STOCK.length).toBeLessThan(.5);
  });
});

describe('light bar', () => {
  it('fills the same outline as the full one, facing outwards', () => {
    const light = lightLingotGeometry(), full = lingotGeometry();
    light.computeBoundingBox(); full.computeBoundingBox();
    expect(light.boundingBox!.max.distanceTo(full.boundingBox!.max)).toBeLessThan(.001);
    expect(light.index!.count / 3).toBe(44);
    const p = light.getAttribute('position'), n = light.getAttribute('normal'), v = [0, 1, 2].map(() => new THREE.Vector3()), at = light.index!;
    for (let t = 0; t < at.count; t += 3) {
      v.forEach((x, k) => x.fromBufferAttribute(p, at.getX(t + k)));
      const face = v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).normalize();
      for (let k = 0; k < 3; k++) expect(face.dot(new THREE.Vector3().fromBufferAttribute(n, at.getX(t + k)))).toBeGreaterThan(.25);
    }
  });
});

describe('merging still parts', () => {
  it('keeps every triangle in place and leaves moving parts free', () => {
    const root = new THREE.Group(), joint = new THREE.Group(), red = () => new THREE.MeshStandardMaterial({ color: 'red' });
    const add = (to: THREE.Object3D, x: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), red()); m.position.x = x; to.add(m); return m; };
    root.position.y = 3; joint.position.x = 10; root.add(joint);
    add(root, 0); add(root, 2).scale.x = -1; add(joint, 1); add(joint, 4);
    const undo = mergeStatic(root, o => o === joint);
    const drawn = () => { const out: THREE.Mesh[] = []; root.traverse(o => { if ((o as THREE.Mesh).isMesh && o.layers.mask) out.push(o as THREE.Mesh); }); return out; };
    expect(drawn().length).toBe(2);
    joint.position.x = 20;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(drawn().find(m => m.parent === joint)!);
    expect([box.min.x, box.max.x, box.min.y]).toEqual([20.5, 24.5, 2.5]);
    undo();
    expect(drawn().length).toBe(4);
  });
  it('keeps painted vertices, and leaves unpainted ones white', () => {
    const root = new THREE.Group(), material = new THREE.MeshStandardMaterial({ vertexColors: true }), painted = new THREE.BoxGeometry(), plain = new THREE.BoxGeometry();
    painted.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 4).fill(.5), 4));
    root.add(new THREE.Mesh(painted, material), new THREE.Mesh(plain, material));
    mergeStatic(root);
    const color = (root.children[2] as THREE.Mesh).geometry.getAttribute('color');
    expect([color.getX(0), color.getZ(23), color.getX(24), color.getZ(47)]).toEqual([.5, .5, 1, 1]);
  });
});
