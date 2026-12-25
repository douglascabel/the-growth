import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { daylightField, patchShader, type Opening } from './daylight';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A 14 m hall with one tall window in the wall at x = -7. */
const windowed: Opening[] = [{ c: v(-7, 2.5, 0), u: v(0, 0, 1), v: v(0, 1.5, 0), n: v(1, 0, 0) }];
const eye = v(0, 1.4, 0);

describe('daylight across the hall', () => {
  const field = daylightField(windowed, v(-7, 0, -7), v(7, 8, 7), eye), [nx, ny] = field.size;
  const at = (i: number, j: number, k: number, axis: number) => field.data[((k * ny + j) * nx + i) * 6 + axis]!;
  it('is always a usable factor', () => {
    for (const value of field.data) { expect(value).toBeGreaterThan(0); expect(value).toBeLessThanOrEqual(2.5); }
  });
  it('is brighter near the window than far from it or in a corner', () => {
    expect(at(3, 0, 9, 2)).toBeGreaterThan(1.5 * at(15, 0, 9, 2));
    expect(at(17, 2, 9, 1)).toBeGreaterThan(at(17, 2, 0, 1));
  });
  it('leaves the light as photographed where the photo was taken', () => {
    const single = daylightField(windowed, eye, eye, eye, [2, 2, 2]);
    for (const value of single.data) expect(value).toBeCloseTo(1, 5);
  });
});

it('patches a material once per change, on top of its own', () => {
  const material = new THREE.MeshStandardMaterial(), calls: string[] = [];
  material.onBeforeCompile = () => { calls.push('own'); };
  patchShader(material, 'a', () => calls.push('a'));
  patchShader(material, 'a', () => calls.push('again'));
  patchShader(material, 'b', () => calls.push('b'));
  material.onBeforeCompile({} as never, {} as never);
  expect(calls).toEqual(['own', 'a', 'b']);
  expect(material.customProgramCacheKey()).toMatch(/\|a\|b$/);
});
