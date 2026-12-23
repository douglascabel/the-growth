import { BAR, type Quat, type Vec } from './growth-sim';
import piles from './gold-piles.json';

/** One bar of the hall's dressing: gold the robot never touches, so it has no physics. */
export type StockBar = { p: Vec; q: Quat };
export type Stock = { at: [number, number]; yaw: number; bars: StockBar[]; pallet?: { w: number; d: number } };
/** Height of the timber pallets under the stacked blocks, m. */
export const PALLET_H = .12;

const yawed = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const settled = (rows: number[][]): StockBar[] => rows.map(r => ({ p: [r[0]!, r[1]!, r[2]!], q: { x: r[3]!, y: r[4]!, z: r[5]!, w: r[6]! } }));

/** A square of ten bars, two long by five wide: turned a quarter on every other layer it bonds the stack. */
const TILE = .3135, STEP_L = TILE / 2, STEP_W = TILE / 5;
/**
 * A vault stack on a pallet, `nx` by `nz` tiles and `layers` high. The top layer is part-used, and
 * bars nobody can see, buried inside the block, are left out.
 */
function block(nx: number, nz: number, layers: number, seed: number): StockBar[] {
  let s = seed;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const out: StockBar[] = [], w = nx * TILE, d = nz * TILE;
  for (let l = 0; l < layers; l++) for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
    // Whole tiles are missing from the last layer, as if bars had been taken off the end.
    if (l === layers - 1 && ix * nz + iz >= nx * nz * .6) continue;
    const across = (l + ix + iz) % 2 === 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 5; j++) {
      const a = (i + .5) * STEP_L - TILE / 2, b = (j + .5) * STEP_W - TILE / 2;
      const x = (ix + .5) * TILE - w / 2 + (across ? b : a), z = (iz + .5) * TILE - d / 2 + (across ? a : b);
      const buried = l < layers - 2 && Math.abs(x) < w / 2 - BAR.L * 1.05 && Math.abs(z) < d / 2 - BAR.L * 1.05;
      if (buried) continue;
      // Laid by hand: a millimetre or two and half a degree out.
      out.push({ p: [x + (rand() - .5) * .0016, PALLET_H + (l + .5) * BAR.H, z + (rand() - .5) * .0016], q: yawed((across ? Math.PI / 2 : 0) + (rand() - .5) * .014) });
    }
  }
  return out;
}
/** A free-standing pillar, two bars one way and two the other. */
function pillar(layers: number, lean: number): StockBar[] {
  return Array.from({ length: layers }, (_, l) => [-1, 1].map((side): StockBar => {
    const o = side * (BAR.L - BAR.W) / 2, across = l % 2 === 1, yaw = Math.sin(l * 12.9) * lean;
    const x = across ? 0 : o, z = across ? o : 0, c = Math.cos(yaw), sn = Math.sin(yaw);
    return { p: [x * c + z * sn, (l + .5) * BAR.H, z * c - x * sn], q: yawed(yaw + (across ? 0 : Math.PI / 2)) };
  })).flat();
}
const shifted = (bars: StockBar[], x: number, z: number): StockBar[] => bars.map(b => ({ ...b, p: [b.p[0] + x, b.p[1], b.p[2] + z] }));

/**
 * Gold standing about the hall: heaps in the corners, blocks on pallets, a few pillars and a fallen
 * tower from an earlier round. All of it is well past the robot's reach and clear of the cables, the door and any bar that rolls away.
 */
export const GOLD_STOCK: Stock[] = [
  { at: [-4.3, -4.2], yaw: .4, bars: settled(piles.large) },
  { at: [-2.2, -5.1], yaw: .12, bars: block(3, 2, 11, 11), pallet: { w: 1.1, d: .78 } },
  { at: [-5.2, -2.1], yaw: 1.5, bars: block(2, 2, 15, 23), pallet: { w: .78, d: .78 } },
  { at: [4.5, -4.4], yaw: -.35, bars: block(3, 3, 13, 37), pallet: { w: 1.1, d: 1.1 } },
  { at: [2.9, -4.9], yaw: 2.1, bars: settled(piles.small) },
  { at: [5.7, -2.9], yaw: .2, bars: [...pillar(17, .05), ...shifted(pillar(23, .04), .06, .42), ...shifted(pillar(9, .07), -.33, .2)] },
  { at: [.5, -5.9], yaw: .5, bars: [...pillar(12, .06), ...shifted(pillar(19, .05), .4, .12)] },
  { at: [-5.0, 1.9], yaw: 1.9, bars: settled(piles.ruin) },
  { at: [5.2, 4.9], yaw: 1.2, bars: settled(piles.small) },
  { at: [5.5, 1.2], yaw: .1, bars: block(2, 3, 9, 71), pallet: { w: .78, d: 1.1 } },
  { at: [-5.1, 4.9], yaw: -.6, bars: block(2, 2, 7, 53), pallet: { w: .78, d: .78 } },
];
