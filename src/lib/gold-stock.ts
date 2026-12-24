import type { Quat, Vec } from './growth-sim';
import piles from './gold-piles.json';

/** One bar of the hall's dressing: gold the robot never touches, so it has no physics. */
export type StockBar = { p: Vec; q: Quat };
/**
 * Whether idle gold may lie here: well beyond the robot and any bar that rolls away, inside the walls, and off
 * the cables and the way in from the door. `margin` asks for that much more room.
 */
export const STOCK_CLEAR = (x: number, z: number, margin: number): boolean =>
  Math.hypot(x, z) > 3.4 + margin && Math.max(Math.abs(x), Math.abs(z)) < 6.88 - margin
  && !(z > 0 && Math.abs(x) < .55 + margin) && !(z > 3 && x < 0 && x > -2.5 - margin);

/** Where every idle bar lies: millimetres and thousandths, settled offline by scripts/bake-gold-piles.ts. */
export const GOLD_STOCK: StockBar[] = Array.from({ length: piles.length / 7 }, (_, i) => {
  const [x, y, z, a, b, c, d] = piles.slice(i * 7, i * 7 + 7).map(v => v / 1000) as [number, number, number, number, number, number, number], n = Math.hypot(a, b, c, d);
  return { p: [x, y, z], q: { x: a / n, y: b / n, z: c / n, w: d / n } };
});
