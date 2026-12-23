import * as THREE from "three";

type V3 = [number, number, number];
type RGB = [number, number, number];
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const hex = (h: string): RGB => new THREE.Color(h).toArray() as RGB;

/** Collects quads into one geometry, so a whole terrace costs a handful of draw calls. */
class Mesher {
  private p: number[] = []; private n: number[] = []; private uv: number[] = []; private c: number[] = [];
  /** Corners anticlockwise seen from outside. UVs default to metres on the wall. */
  quad(q: [V3, V3, V3, V3], colour: RGB | [RGB, RGB, RGB, RGB], uv?: [number, number][], normal?: V3) {
    const [a, b, , d] = q, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3, f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as V3;
    const x: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...x) || 1;
    const nn = normal ?? [x[0] / l, x[1] / l, x[2] / l], side = Math.abs(nn[0]) > .7, flat = Math.abs(nn[1]) > .7;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const v = q[i]!, t = uv?.[i] ?? (flat ? [v[0], v[2]] : side ? [v[2], v[1]] : [v[0], v[1]]), c = (Array.isArray(colour[0]) ? colour[i] : colour) as RGB;
      this.p.push(...v); this.n.push(...nn); this.uv.push(t[0]!, t[1]!); this.c.push(...c);
    }
  }
  /** Upright panel facing the street, with its own colour at the foot and the head. */
  panel(x0: number, x1: number, y0: number, y1: number, z: number, foot: RGB, head: RGB = foot, uv?: [number, number][]) {
    this.quad([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [foot, foot, head, head], uv);
  }
  /** Box standing out from z0 to z1; its back is never seen. The underside is kept dark. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB) {
    this.panel(x0, x1, y0, y1, z1, c);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], mul(c, .85));
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], mul(c, .85));
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], c);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], mul(c, .5));
  }
  pot(x: number, y: number, z: number, r: number, h: number, c: RGB) {
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2, b = (i + 1) / 7 * Math.PI * 2, at = (t: number, k: number, yy: number): V3 => [x + Math.sin(t) * r * k, yy, z + Math.cos(t) * r * k];
      this.quad([at(a, 1, y), at(b, 1, y), at(b, .8, y + h), at(a, .8, y + h)], mul(c, .8 + .2 * Math.cos(a)));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/** Storey heights, m: the shops, then each floor of flats. */
const SHOP_H = 4.1, FLOOR_H = 3.2;
/** Window and shopfront pictures side by side in their atlases. */
export const WINDOW_KINDS = 8, SHOP_KINDS = 4;
const SHOP_PAINT = ["#1f3a30", "#3a1518", "#1a2438", "#15171a", "#5a4526", "#2e3f45"], AWNING = ["#7a1f24", "#1f4a3a", "#c9b58d", "#26344f", "#a34a22"];
const WHITE: RGB = hex("#ddd8cc"), IRON: RGB = hex("#15171a"), ZINC: RGB = hex("#8b9299"), SLATE: RGB = hex("#5b636c"), CLAY: RGB = hex("#a5603e"), BRICK: RGB = hex("#c3ab8c");

export type TerraceParts = { stone: THREE.BufferGeometry; trim: THREE.BufferGeometry; windows: THREE.BufferGeometry; shops: THREE.BufferGeometry; iron: THREE.BufferGeometry; roof: THREE.BufferGeometry };

/**
 * A row of Haussmann buildings, modelled rather than painted: shopfronts between rusticated piers,
 * French windows set deep in moulded surrounds, wrought-iron balconies on consoles along the
 * second and fifth floors, a bracketed cornice, and zinc mansards with dormers and chimney
 * walls. Local +z faces the street. Vertex colours carry the shade under ledges and in reveals.
 */
export function haussmannTerrace(length: number, rand: () => number): TerraceParts {
  const stone = new Mesher(), trim = new Mesher(), windows = new Mesher(), shops = new Mesher(), iron = new Mesher(), roof = new Mesher();
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;
  /** A pane cut from an atlas, tipped a hair from true so no two mirror the same patch of sky. */
  const pane = (to: Mesher, kinds: number, kind: number, x0: number, x1: number, y0: number, y1: number, z: number, light: number) => {
    const u = kind / kinds, w = 1 / kinds, tilt: V3 = [(rand() - .5) * .09, (rand() - .5) * .07, 1], l = Math.hypot(...tilt);
    to.quad([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [light, light, light], [[u, 0], [u + w, 0], [u + w, 1], [u, 1]], [tilt[0] / l, tilt[1] / l, tilt[2] / l]);
  };
  /** Wall round one opening, and the opening's four reveals. */
  const pierced = (x0: number, x1: number, y0: number, y1: number, o: { x0: number; x1: number; y0: number; y1: number }, depth: number, c: RGB, headShade: number) => {
    const head = mul(c, headShade), split = Math.min(y1 - .02, Math.max(o.y1, y1 - .75));
    for (const [a, b] of [[x0, o.x0], [o.x1, x1]] as const) { stone.panel(a, b, y0, split, 0, c); stone.panel(a, b, split, y1, 0, c, head); }
    stone.panel(o.x0, o.x1, o.y1, y1, 0, c, head);
    if (o.y0 > y0) stone.panel(o.x0, o.x1, y0, o.y0, 0, c);
    const lit = mul(c, .82), deep = mul(c, .42);
    stone.quad([[o.x0, o.y0, 0], [o.x0, o.y0, -depth], [o.x0, o.y1, -depth], [o.x0, o.y1, 0]], [lit, deep, deep, lit]);
    stone.quad([[o.x1, o.y0, -depth], [o.x1, o.y0, 0], [o.x1, o.y1, 0], [o.x1, o.y1, -depth]], [deep, lit, lit, deep]);
    stone.quad([[o.x0, o.y1, 0], [o.x0, o.y1, -depth], [o.x1, o.y1, -depth], [o.x1, o.y1, 0]], [mul(c, .5), mul(c, .25), mul(c, .25), mul(c, .5)]);
    stone.quad([[o.x0, o.y0, 0], [o.x1, o.y0, 0], [o.x1, o.y0, -depth], [o.x0, o.y0, -depth]], [lit, lit, deep, deep]);
  };
  /** Casement window: painted frame, meeting stiles and glazing bars before a pane. */
  const casement = (x0: number, x1: number, y0: number, y1: number, z: number, kind: number, shade: number) => {
    const paint = mul(WHITE, shade), mid = (x0 + x1) / 2, bar = (a: number, b: number, c: number, d: number, t = .05) => trim.box(a, b, c, d, z, z + t, paint);
    pane(windows, WINDOW_KINDS, kind, x0, x1, y0, y1, z, shade);
    if (kind === WINDOW_KINDS - 1) return; // shutters closed: nothing of the window shows
    bar(x0, x0 + .07, y0, y1); bar(x1 - .07, x1, y0, y1); bar(x0, x1, y1 - .07, y1); bar(x0, x1, y0, y0 + .22); bar(mid - .05, mid + .05, y0, y1, .06);
    for (const k of [.36, .68]) bar(x0, x1, y0 + (y1 - y0) * k, y0 + (y1 - y0) * k + .035, .035);
  };
  const railing = (x0: number, x1: number, y: number, z: number, h: number) => {
    iron.quad([[x0, y, z], [x1, y, z], [x1, y + h, z], [x0, y + h, z]], [1, 1, 1], [[x0, 0], [x1, 0], [x1, 1], [x0, 1]]);
    trim.box(x0, x1, y + h, y + h + .045, z - .03, z + .03, IRON);
  };
  const returnRail = (x: number, y: number, z: number, h: number) => iron.quad([[x, y, 0], [x, y, z], [x, y + h, z], [x, y + h, 0]], [1, 1, 1], [[0, 0], [z, 0], [z, 1], [0, 1]]);

  const building = (left: number, width: number, floors: number) => {
    const right = left + width, bays = Math.max(3, Math.round(width / 2.75)), bw = width / bays, top = SHOP_H + floors * FLOOR_H;
    const warm = rand(), age = .84 + rand() * .16, c: RGB = [(.93 + warm * .05) * age, (.83 + warm * .03) * age, (.655 - warm * .03) * age];
    const paint = hex(pick(SHOP_PAINT)), door = Math.floor(rand() * bays), awnings = rand() > .4 ? hex(pick(AWNING)) : null;
    // Street level.
    for (let b = 0; b < bays; b++) {
      const x0 = left + b * bw, x1 = x0 + bw, isDoor = b === door, o = isDoor ? { x0: x0 + .5, x1: x1 - .5, y0: 0, y1: 3.3 } : { x0: x0 + .3, x1: x1 - .3, y0: 0, y1: 3.45 };
      pierced(x0, x1, 0, SHOP_H, o, isDoor ? .45 : .3, c, .6);
      // Rusticated piers: every course stands proud, with a real joint between.
      for (let k = 0; k < 8; k++) for (const [a, d] of [[x0 + .02, o.x0 - .03], [o.x1 + .03, x1 - .02]] as const) stone.box(a, d, .12 + k * .46, .12 + k * .46 + .415, 0, .05, mul(c, .97 + rand() * .06));
      if (isDoor) {
        // Porte-cochère: two panelled leaves under a fanlight.
        const wood = mul(paint, 1.1), z = -.42, mid = (o.x0 + o.x1) / 2;
        trim.panel(o.x0, o.x1, 0, 2.65, z, wood); pane(windows, WINDOW_KINDS, 0, o.x0, o.x1, 2.7, 3.3, z, .7);
        for (const s of [0, 1]) for (const [a, d] of [[.25, .85], [1, 1.6], [1.72, 2.5]] as const) { const l = s ? mid + .1 : o.x0 + .1; trim.box(l, l + (o.x1 - o.x0) / 2 - .2, a, d, z, z + .05, mul(wood, 1.25)); }
        trim.box(o.x0, o.x1, 2.62, 2.74, z, z + .1, wood); trim.box(mid - .02, mid + .02, 0, 2.65, z, z + .07, mul(wood, .6));
        stone.box(o.x0 - .2, o.x1 + .2, 3.32, 3.6, 0, .18, c);
      } else {
        const z = -.26, wide = o.x1 - o.x0;
        pane(shops, SHOP_KINDS, Math.floor(rand() * SHOP_KINDS), o.x0, o.x1, .45, 2.85, z, 1);
        trim.box(o.x0, o.x1, 0, .47, z, z + .07, paint); trim.box(o.x0, o.x1, 2.84, 3.45, z, .12, paint);
        trim.box(o.x0 + .1, o.x1 - .1, 2.98, 3.3, .1, .135, mul(paint, 1.5)); trim.box(o.x0 - .05, o.x1 + .05, 3.42, 3.52, 0, .2, mul(paint, 1.2));
        for (const k of [0, .33, .66, 1]) trim.box(o.x0 + k * (wide - .07), o.x0 + k * (wide - .07) + .07, .45, 2.86, z, z + .08, paint);
        trim.box(o.x0, o.x1, 2.3, 2.35, z, z + .06, paint);
        if (awnings && rand() > .25) {
          const a0 = o.x0 - .05, a1 = o.x1 + .05, lip = mul(awnings, .8);
          trim.quad([[a0, 2.5, 1.25], [a1, 2.5, 1.25], [a1, 3.05, .14], [a0, 3.05, .14]], awnings);
          trim.quad([[a0, 3.05, .13], [a1, 3.05, .13], [a1, 2.49, 1.24], [a0, 2.49, 1.24]], mul(awnings, .35));
          trim.panel(a0, a1, 2.28, 2.5, 1.25, lip); trim.quad([[a1, 2.28, 1.245], [a0, 2.28, 1.245], [a0, 2.5, 1.245], [a1, 2.5, 1.245]], mul(lip, .5));
        }
      }
    }
    stone.box(left, right, 0, .12, 0, .1, mul(c, .62));
    stone.box(left, right, SHOP_H - .28, SHOP_H - .1, 0, .16, c); stone.box(left, right, SHOP_H - .1, SHOP_H, 0, .26, c);
    // Flats.
    for (let f = 0; f < floors; f++) {
      const y0 = SHOP_H + f * FLOOR_H, y1 = y0 + FLOOR_H, balcony = f === 1 || f === floors - 1, overhead = f === 0 || f === floors - 2 ? .5 : f === floors - 1 ? .45 : .86;
      const h = f === floors - 1 ? 2.2 : f === 1 ? 2.55 : 2.4;
      for (let b = 0; b < bays; b++) {
        const x0 = left + b * bw, x1 = x0 + bw, m = (x0 + x1) / 2, o = { x0: m - .6, x1: m + .6, y0: y0 + .14, y1: y0 + .14 + h };
        pierced(x0, x1, y0, y1, o, .3, c, overhead);
        const roll = rand(), kind = roll > .93 ? WINDOW_KINDS - 1 : Math.floor(roll / .93 * (WINDOW_KINDS - 1));
        casement(o.x0, o.x1, o.y0, o.y1, -.27, kind, f === 0 || f === floors - 2 ? .78 : .92);
        // Moulded surround, and a hood on consoles over the noble floor.
        for (const [a, d] of [[o.x0 - .2, o.x0], [o.x1, o.x1 + .2]] as const) stone.box(a, d, o.y0, o.y1 + .16, 0, .06, c);
        stone.box(o.x0 - .2, o.x1 + .2, o.y1, o.y1 + .18, 0, .075, c);
        if (f === 1 || f === 2) {
          stone.box(o.x0 - .32, o.x1 + .32, o.y1 + .28, o.y1 + .4, 0, .3, c);
          for (const s of [o.x0 - .22, o.x1 + .08]) stone.box(s, s + .14, o.y1 + .02, o.y1 + .28, 0, .2, c);
          if (f === 1) stone.quad([[o.x0 - .3, o.y1 + .4, .2], [o.x1 + .3, o.y1 + .4, .2], [m, o.y1 + .62, .2], [m, o.y1 + .62, .2]], c);
        } else stone.box(m - .13, m + .13, o.y1 - .02, o.y1 + .3, 0, .13, c);
        if (!balcony) { stone.box(o.x0 - .22, o.x1 + .22, o.y0 - .12, o.y0, 0, .2, c); railing(o.x0 - .08, o.x1 + .08, o.y0 + .02, .14, .85); }
        else for (const s of [x0 + .16, x1 - .34]) { stone.box(s, s + .18, y0 - .3, y0, 0, .52, c); stone.box(s, s + .18, y0 - .52, y0 - .3, 0, .28, c); }
      }
      if (balcony) {
        stone.box(left + .1, right - .1, y0, y0 + .15, 0, .78, c);
        railing(left + .14, right - .14, y0 + .15, .73, .92); returnRail(left + .14, y0 + .15, .73, .92); returnRail(right - .14, y0 + .15, .73, .92);
      } else if (f > 0) stone.box(left, right, y0 - .03, y0 + .09, 0, .11, c);
      // Dressed corner stones, long and short by turns.
      for (let k = 0; k < 7; k++) { const w = k % 2 ? .5 : .34, y = y0 + .1 + k * .44; if (balcony && k === 0) continue; stone.box(left + .01, left + w, y, y + .4, 0, .05, c); stone.box(right - w, right - .01, y, y + .4, 0, .05, c); }
    }
    // Cornice: dentils, then three steps out.
    for (let x = left + .1; x < right - .2; x += .5) stone.box(x, x + .2, top - .12, top + .14, 0, .34, c);
    stone.box(left, right, top - .3, top - .12, 0, .1, c); stone.box(left, right, top + .14, top + .3, 0, .46, c); stone.box(left, right, top + .3, top + .42, 0, .6, c);
    trim.box(left, right, top + .42, top + .52, .3, .56, mul(ZINC, .8));
    // Mansard: a steep zinc face, a shallow top, and party walls carrying the chimneys.
    const y = top + .42, rise = 2.75, back = -1.15, slope: RGB = rand() > .35 ? ZINC : SLATE;
    roof.quad([[left, y, .1], [right, y, .1], [right, y + rise, back], [left, y + rise, back]], [mul(slope, .75), mul(slope, .75), slope, slope], [[left, 0], [right, 0], [right, 1], [left, 1]]);
    roof.quad([[left, y + rise, back], [right, y + rise, back], [right, y + rise + 1.2, -6], [left, y + rise + 1.2, -6]], mul(ZINC, 1.05), [[left, 0], [right, 0], [right, 1.5], [left, 1.5]]);
    trim.box(left, right, y + rise - .06, y + rise + .08, back - .1, back + .08, mul(ZINC, .9));
    for (let b = 0; b < bays; b++) {
      const m = left + (b + .5) * bw, w = .55, d0 = y + .1, d1 = y + 1.95, z = -.02;
      stone.box(m - w - .16, m - w, d0, d1, -1.1, z, c); stone.box(m + w, m + w + .16, d0, d1, -1.1, z, c); stone.box(m - w - .16, m + w + .16, d1, d1 + .2, -1.1, z + .1, c);
      casement(m - w, m + w, d0, d1, z - .16, Math.floor(rand() * (WINDOW_KINDS - 1)), .95);
      roof.quad([[m - w - .24, d1 + .2, z + .16], [m + w + .24, d1 + .2, z + .16], [m, d1 + .62, z + .02], [m, d1 + .62, z + .02]], mul(slope, 1.05));
      roof.quad([[m + w + .24, d1 + .2, z + .16], [m + w + .24, d1 + .2, -1.4], [m, d1 + .62, -1.4], [m, d1 + .62, z + .02]], slope);
      roof.quad([[m - w - .24, d1 + .2, -1.4], [m - w - .24, d1 + .2, z + .16], [m, d1 + .62, z + .02], [m, d1 + .62, -1.4]], slope);
    }
    for (const x of [left, right - .32]) {
      stone.box(x, x + .32, y, y + rise + 1.1, -2.2, back + .35, BRICK); stone.box(x - .05, x + .37, y + rise + 1.1, y + rise + 2.1, -3.9, back - .1, BRICK); stone.box(x - .1, x + .42, y + rise + 2.1, y + rise + 2.2, -3.95, back - .05, mul(BRICK, .85));
      for (let k = 0; k < 6; k++) roof.pot(x + .16, y + rise + 2.2, back - .4 - k * .42, .11, .3 + rand() * .3, mul(CLAY, .8 + rand() * .4));
    }
    // Blind side walls, seen where a row ends, and a rainwater pipe down the joint.
    for (const [x, s] of [[left, -1], [right, 1]] as const) stone.quad(s < 0 ? [[x, 0, -12], [x, 0, 0], [x, y, 0], [x, y, -12]] : [[x, 0, 0], [x, 0, -12], [x, y, -12], [x, y, 0]], mul(BRICK, .95));
    trim.box(right - .1, right - .01, .3, top - .3, .06, .16, hex("#6d6c68"));
  };
  for (let x = -length / 2; x < length / 2 - 4;) {
    const width = Math.min(length / 2 - x, 11 + rand() * 6.5);
    building(x, width, 5 + (rand() > .55 ? 1 : 0));
    x += width;
  }
  return { stone: stone.geometry(), trim: trim.geometry(), windows: windows.geometry(), shops: shops.geometry(), iron: iron.geometry(), roof: roof.geometry() };
}
