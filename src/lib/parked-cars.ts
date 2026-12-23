import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Knots = [number, number][];
/**
 * A car body as curves along its length (nose at +x, metres): `top` the centre silhouette, `belt`
 * the foot of the side windows, `half` the half width; `roof` the roof's half width. `glass`
 * lists the side windows, `screen` and `rear` the front and back panes seen from above.
 */
export type CarStyle = {
  L: number; top: Knots; belt: Knots; half: Knots; roof: number; axle: [number, number]; wheel: number;
  glass: [number, number][][]; screen: [number, number]; rear?: [number, number]; doors: number[]; bonnet: number; sill: number;
};
export const CAR_STYLES: Record<"hatch" | "saloon" | "van", CarStyle> = {
  hatch: {
    L: 4, roof: .56, axle: [1.27, -1.25], wheel: .315, bonnet: 1.02, sill: .2, screen: [.4, 1.06], rear: [-1.88, -1.55], doors: [.72, -.28, -1.02],
    top: [[-2, .62], [-1.95, .9], [-1.88, 1.02], [-1.6, 1.35], [-1.25, 1.45], [-.4, 1.49], [.15, 1.45], [.42, 1.36], [1.08, .985], [1.4, .91], [1.76, .79], [1.92, .66], [2, .5]],
    belt: [[-2, .55], [-1.9, .9], [-1.5, .97], [0, .905], [1.1, .87], [1.5, .82], [1.85, .68], [2, .44]],
    half: [[-2, .6], [-1.92, .75], [-1.65, .835], [-.6, .865], [.8, .865], [1.5, .835], [1.8, .74], [1.93, .62], [2, .5]],
    glass: [[[.86, .93], [.3, 1.325], [-.24, 1.375], [-.26, .95]], [[-.36, .955], [-.34, 1.375], [-.98, 1.345], [-1.08, .985]], [[-1.18, .995], [-1.08, 1.335], [-1.3, 1.29], [-1.52, 1.08], [-1.5, 1.02]]],
  },
  saloon: {
    L: 4.6, roof: .56, axle: [1.44, -1.36], wheel: .33, bonnet: 1.0, sill: .19, screen: [.28, 1.04], rear: [-1.72, -1.02], doors: [.68, -.34, -1.14],
    top: [[-2.3, .62], [-2.24, .9], [-2.1, 1.0], [-1.75, 1.04], [-1.1, 1.34], [-.7, 1.42], [-.2, 1.44], [.3, 1.33], [1.06, .97], [1.5, .9], [2.0, .77], [2.2, .64], [2.3, .48]],
    belt: [[-2.3, .55], [-2.2, .86], [-1.7, .95], [0, .9], [1.1, .86], [1.6, .82], [2.1, .67], [2.3, .42]],
    half: [[-2.3, .62], [-2.2, .78], [-1.85, .86], [-.6, .89], [.9, .89], [1.7, .855], [2.05, .77], [2.22, .63], [2.3, .5]],
    glass: [[[.84, .92], [.2, 1.285], [-.3, 1.335], [-.32, .935]], [[-.42, .94], [-.4, 1.335], [-.86, 1.29], [-1.2, .96]], [[-1.28, .965], [-.98, 1.24], [-1.46, 1.03], [-1.5, .975]]],
  },
  van: {
    L: 4.5, roof: .7, axle: [1.42, -1.38], wheel: .325, bonnet: 1.36, sill: .22, screen: [.72, 1.42], doors: [.98, -.02, -1.0],
    top: [[-2.25, .7], [-2.23, 1.3], [-2.18, 1.72], [-2.05, 1.8], [-1, 1.84], [.2, 1.82], [.66, 1.72], [1.42, 1.13], [1.7, 1.03], [2.02, .88], [2.17, .7], [2.25, .5]],
    belt: [[-2.25, .6], [-2.15, 1.06], [0, 1.04], [1.3, 1.0], [1.75, .92], [2.08, .74], [2.25, .46]],
    half: [[-2.25, .78], [-2.18, .87], [-1.9, .905], [.9, .905], [1.6, .88], [1.95, .8], [2.15, .66], [2.25, .52]],
    glass: [[[1.16, 1.08], [.6, 1.56], [.08, 1.6], [.06, 1.09]]],
  },
};

/** Monotone interpolation through knots: no overshoot between a bumper and a bonnet. */
function curve(knots: Knots) {
  const n = knots.length, slope = knots.slice(1).map((k, i) => (k[1] - knots[i]![1]) / (k[0] - knots[i]![0]));
  const m = knots.map((_, i) => i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]! : slope[i - 1]! * slope[i]! <= 0 ? 0 : 2 * slope[i - 1]! * slope[i]! / (slope[i - 1]! + slope[i]!));
  return (x: number) => {
    let i = 0; while (i < n - 2 && x > knots[i + 1]![0]) i++;
    const [a, ya] = knots[i]!, [b, yb] = knots[i + 1]!, h = b - a, t = Math.min(1, Math.max(0, (x - a) / h)), t2 = t * t, t3 = t2 * t;
    return ya * (2 * t3 - 3 * t2 + 1) + m[i]! * h * (t3 - 2 * t2 + t) + yb * (3 * t2 - 2 * t3) + m[i + 1]! * h * (t3 - t2);
  };
}
/** Livery sheet: side view on top, plan below, then nose and tail. Pixels per metre and size. */
const S = 220, W = 1024, SIDE_H = 420, PLAN_H = 430, END_H = 420, H = SIDE_H + PLAN_H + END_H;
const sideUV = (x: number, y: number) => [W / 2 + x * S, SIDE_H - 8 - y * S] as const;
const planUV = (x: number, z: number) => [W / 2 + x * S, SIDE_H + PLAN_H / 2 + z * S] as const;
const endUV = (z: number, y: number, front: boolean) => [W * (front ? .25 : .75) + z * S, H - 8 - y * S] as const;
const uv = ([px, py]: readonly [number, number]) => [px / W, 1 - py / H] as const;

/** The shell, lofted from cross-sections; each face is projected on the livery view it faces most. */
function shell(style: CarStyle): THREE.BufferGeometry {
  const top = curve(style.top), belt = curve(style.belt), half = curve(style.half), E = style.L / 2, N = 110;
  const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const rings: THREE.Vector3[][] = [];
  const PER = [3, 4, 4, 2, 7, 4, 5]; let ROOF_ROW = 0; PER.slice(0, 5).forEach(n => { ROOF_ROW += n; });
  for (let i = 0; i <= N; i++) {
    // Closer stations at nose and tail, where the shape turns fastest.
    const s = i / N * 2 - 1, x = E * (.55 * s + .45 * Math.sin(s * Math.PI / 2)), T = top(x), B = Math.min(belt(x), T - .035), w = half(x), g = smooth(.06, .34, T - B);
    const end = smooth(E - .32, E, Math.abs(x)), low = style.sill + end * .1, mid = Math.min(.6, (low + B) / 2 + .06);
    const wr = Math.min(style.roof, w * .84), pts = [
      [w * .9, low], [w * .985, low + .07], [w, mid], [w * .985, B - .05], [w * .945, B],
      [w * .86 + (wr - w * .86) * g, T - .028 - .035 * g], [(w * .55) + (wr * .82 - w * .55) * g, T - .008 - .006 * g], [0, T],
    ].map(([z, y]) => new THREE.Vector3(x, y, z));
    const ring: THREE.Vector3[] = [pts[0]!.clone()];
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[Math.max(0, k - 1)]!, p1 = pts[k]!, p2 = pts[k + 1]!, p3 = k + 2 < pts.length ? pts[k + 2]! : new THREE.Vector3(x, pts[6]!.y, -pts[6]!.z);
      // Side windows are nearly flat; the belt line itself is a soft crease.
      const c = new THREE.CatmullRomCurve3([p0, p1, p2, p3], false, "centripetal");
      for (let q = 1; q <= PER[k]!; q++) ring.push(k === 4 ? p1.clone().lerp(p2, q / PER[k]!).add(new THREE.Vector3(0, 0, .022 * g * Math.sin(q / PER[k]! * Math.PI))) : c.getPoint((1 + q / PER[k]!) / 3));
    }
    rings.push(ring);
  }
  const M = rings[0]!.length, positions: number[] = [], index: number[] = [], rows: number[] = [];
  for (const side of [1, -1]) {
    const base = positions.length / 3;
    for (const ring of rings) for (const p of ring) positions.push(p.x, p.y, p.z * side);
    for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
      const a = base + i * M + j, b = a + M, c = b + 1, d = a + 1;
      index.push(...(side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); rows.push(j, j);
    }
    // Close the bumpers.
    for (const [i, s] of [[0, -1], [N, 1]] as const) for (let j = 0; j < M - 1; j++) {
      const k = positions.length / 3, p = rings[i]![j]!, q = rings[i]![j + 1]!;
      positions.push(p.x, p.y, p.z * side, q.x, q.y, q.z * side, p.x, p.y, 0, q.x, q.y, 0);
      index.push(...(side * s > 0 ? [k, k + 2, k + 3, k, k + 3, k + 1] : [k, k + 3, k + 2, k, k + 1, k + 3])); rows.push(-1, -1);
    }
  }
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); indexed.setIndex(index); indexed.computeVertexNormals();
  // The two halves meet on the centre line, and the caps on the bumpers: level their normals.
  const nor = indexed.getAttribute("normal"), pos = indexed.getAttribute("position");
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i)) < 1e-6) { const v = new THREE.Vector3(nor.getX(i), nor.getY(i), 0).normalize(); nor.setXYZ(i, v.x, v.y, v.z); }
  const g = indexed.toNonIndexed(), p = g.getAttribute("position"), uvs = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), row = rows[t / 3]!, x = (a.x + b.x + c.x) / 3;
    const end = row < 0 || Math.abs(x) > E - .34 && Math.abs(n.x) > .66;
    [a, b, c].forEach((v, k) => { const [s, r] = uv(end ? endUV(v.z, v.y, x > 0) : row >= ROOF_ROW ? planUV(v.x, v.z) : sideUV(v.x, v.y)); uvs[(t + k) * 2] = s; uvs[(t + k) * 2 + 1] = r; });
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  // Door mirrors, painted like the body.
  const [mu, mv] = uv(planUV(style.bonnet + .3, .3));
  const mirrors = [-1, 1].map(s => {
    const m = new THREE.SphereGeometry(1, 14, 10).toNonIndexed(), x = style.screen[1] - .3; m.scale(.05, .065, .095); m.translate(x, belt(x) + .08, s * (half(x) + .045));
    const q = m.getAttribute("uv"); for (let i = 0; i < q.count; i++) q.setXY(i, mu, mv); return m;
  });
  return mergeGeometries([g, ...mirrors]);
}

/** Paints the livery: colour (white where the paint colour goes) and paint mask, roughness, metalness. */
function livery(style: CarStyle, plate: string) {
  const make = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return { c, g: c.getContext("2d")! }; };
  const colour = make(), surface = make(), both = [colour.g, surface.g];
  type Finish = [string, string];
  // Second entry: R paint mask, G roughness, B metalness.
  const PAINT: Finish = ["#fff", "rgb(255,82,90)"], GLASS: Finish = ["#0b0f11", "rgb(0,10,0)"], BLACK: Finish = ["#121314", "rgb(0,165,0)"], GLOSS: Finish = ["#070809", "rgb(0,45,0)"],
    CHROME: Finish = ["#c9ccce", "rgb(0,45,255)"], LAMP: Finish = ["#d5dde2", "rgb(0,20,90)"], RED: Finish = ["#8c0d10", "rgb(0,30,0)"], SEAM: Finish = ["#17181a", "rgb(0,200,0)"];
  const draw = (f: Finish, path: (g: CanvasRenderingContext2D) => void, line = 0) => both.forEach((g, i) => { g.beginPath(); path(g); g.lineJoin = g.lineCap = "round"; if (line) { g.strokeStyle = f[i]!; g.lineWidth = line; g.stroke(); } else { g.fillStyle = f[i]!; g.fill(); } });
  type At = (a: number, b: number) => readonly [number, number];
  const poly = (at: At, pts: [number, number][]) => (g: CanvasRenderingContext2D) => { pts.forEach(([a, b], i) => i ? g.lineTo(...at(a, b)) : g.moveTo(...at(a, b))); g.closePath(); };
  const open = (at: At, pts: [number, number][]) => (g: CanvasRenderingContext2D) => pts.forEach(([a, b], i) => i ? g.lineTo(...at(a, b)) : g.moveTo(...at(a, b)));
  const rect = (at: At, a: number, b: number, w: number, h: number) => poly(at, [[a, b], [a + w, b], [a + w, b + h], [a, b + h]]);
  both.forEach((g, i) => { g.fillStyle = PAINT[i]!; g.fillRect(0, 0, W, H); });
  const E = style.L / 2, belt = curve(style.belt), half = curve(style.half);
  // Side.
  draw(BLACK, rect(sideUV, -E, 0, 2 * E, style.sill + .1));
  for (const pane of style.glass) { draw(GLOSS, poly(sideUV, pane), 13); draw(GLASS, poly(sideUV, pane)); }
  for (const x of style.doors) draw(SEAM, open(sideUV, [[x + .03, style.sill + .1], [x, .6], [x, belt(x) - .01]]), 2);
  draw(SEAM, open(sideUV, [[style.doors.at(-1)!, style.sill + .13], [style.doors[0]!, style.sill + .13]]), 2);
  style.doors.slice(1).forEach(x => { draw(BLACK, rect(sideUV, x + .06, belt(x) - .115, .2, .035)); draw(PAINT, rect(sideUV, x + .06, belt(x) - .1, .19, .026)); });
  draw(SEAM, open(sideUV, [[style.bonnet - .05, belt(style.bonnet) - .02], [E - .3, belt(E - .3) - .03]]), 2);
  draw(LAMP, poly(sideUV, [[E - .5, belt(E - .5) - .05], [E, belt(E - .2) - .06], [E, belt(E - .2) - .2], [E - .3, belt(E - .3) - .2]]));
  draw(RED, poly(sideUV, [[-E, belt(-E + .15) - .02], [-E + .3, belt(-E + .3) - .02], [-E + .22, belt(-E + .2) - .22], [-E, belt(-E + .15) - .24]]));
  draw(SEAM, open(sideUV, [[E - .42, style.sill + .1], [E - .38, .56], [E, .56]]), 2); draw(SEAM, open(sideUV, [[-E + .4, style.sill + .1], [-E + .36, .6], [-E, .6]]), 2);
  // Plan: screens in their black surrounds, bonnet lines, wipers.
  for (const [a, b] of [style.screen, ...(style.rear ? [style.rear] : [])]) {
    const front = a === style.screen[0], w = (x: number) => Math.min(half(x) * .86, style.roof + (front ? (x - a) / (b - a) : (b - x) / (b - a)) * .13) - .03;
    const shape: [number, number][] = [[a, -w(a)], [b, -w(b)], [b + (front ? .05 : 0), 0], [b, w(b)], [a, w(a)], [a - (front ? 0 : .03), 0]];
    draw(GLOSS, poly(planUV, shape), 12); draw(GLASS, poly(planUV, shape));
    if (front) for (const z of [-.42, .12]) draw(BLACK, open(planUV, [[b - .02, z], [b - .16, z + .46]]), 4);
  }
  draw(BLACK, rect(planUV, style.bonnet + .06, -.62, .05, 1.24));
  for (const s of [-1, 1]) draw(SEAM, open(planUV, [[style.bonnet + .1, s * half(style.bonnet) * .82], [E - .25, s * half(E - .3) * .8], [E - .2, 0]]), 2);
  if (style.rear) draw(SEAM, open(planUV, [[style.rear[0] - .05, -.68], [style.rear[0] - .05, .68]]), 2);
  // Nose: headlamps, grille, intake and number plate.
  const nose: At = (z, y) => endUV(z, y, true), tail: At = (z, y) => endUV(z, y, false), hy = belt(E - .2) - .2;
  draw(BLACK, rect(nose, -1, 0, 2, style.sill + .16)); draw(GLOSS, poly(nose, [[-.36, hy + .1], [.36, hy + .1], [.3, hy - .03], [-.3, hy - .03]])); draw(CHROME, open(nose, [[-.34, hy + .06], [.34, hy + .06]]), 3); draw(CHROME, open(nose, [[-.31, hy + .01], [.31, hy + .01]]), 3);
  draw(CHROME, g => { const [px, py] = nose(0, hy + .1); g.arc(px, py, 10, 0, 7); });
  for (const s of [-1, 1]) {
    draw(GLOSS, poly(nose, [[s * .38, hy + .12], [s * .95, hy + .17], [s * .95, hy], [s * .44, hy - .02]])); draw(LAMP, poly(nose, [[s * .42, hy + .1], [s * .9, hy + .145], [s * .9, hy + .02], [s * .47, hy + .01]]));
    draw(GLOSS, rect(nose, s * .55 - .09, style.sill + .19, .18, .07));
    const ty = belt(-E + .2);
    draw(RED, poly(tail, [[s * .46, ty - .06], [s * .95, ty - .02], [s * .95, ty - .24], [s * .5, ty - .2]])); draw(LAMP, rect(tail, s * .62 - .06, ty - .17, .12, .04));
  }
  draw(GLOSS, rect(nose, -.5, style.sill + .18, 1, .09)); draw(BLACK, rect(tail, -1, 0, 2, style.sill + .2)); draw(SEAM, open(tail, [[-.66, .56], [.66, .56]]), 3);
  if (!style.rear) for (const s of [-1, 1]) { draw(GLOSS, rect(tail, s * .4 - .3, 1.12, .6, .46)); draw(GLASS, rect(tail, s * .4 - .28, 1.14, .56, .42)); draw(SEAM, open(tail, [[0, .5], [0, 1.75]]), 3); }
  for (const [at, y, bg] of [[nose, style.sill + .19, "#ecebe4"], [tail, style.rear ? .6 : .66, "#ecebe4"]] as const) {
    draw([bg, "rgb(0,120,0)"], rect(at, -.26, y, .52, .11)); draw(["#1c3f94", "rgb(0,120,0)"], rect(at, -.26, y, .035, .11)); draw(["#1c3f94", "rgb(0,120,0)"], rect(at, .225, y, .035, .11));
    const [px, py] = at(0, y + .055); colour.g.fillStyle = "#15161a"; colour.g.font = "600 19px Arial, sans-serif"; colour.g.textAlign = "center"; colour.g.textBaseline = "middle"; colour.g.fillText(plate, px, py + 1);
  }
  // Wheel arches: a plastic lip, then cut clean through.
  for (const x of style.axle) {
    const [px, py] = sideUV(x, style.wheel);
    draw(BLACK, g => g.arc(px, py, (style.wheel + .075) * S, 0, 7));
    both.forEach(g => { g.save(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(px, py, (style.wheel + .045) * S, 0, 7); g.fill(); g.restore(); });
  }
  const map = new THREE.CanvasTexture(colour.c), finish = new THREE.CanvasTexture(surface.c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = finish.anisotropy = 8;
  return { map, finish };
}

/** Lacquered paint in each instance's colour, with glass, lamps, trim and cut-out arches from the livery. */
function bodyMaterial(style: CarStyle, plate: string) {
  const { map, finish } = livery(style, plate);
  const m = new THREE.MeshPhysicalMaterial({ map, roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .04, alphaTest: .5, side: THREE.DoubleSide });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
      #ifdef USE_COLOR
        diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, texture2D( roughnessMap, vRoughnessMapUv ).r );
      #endif`).replace("vec3 totalEmissiveRadiance", "if ( ! gl_FrontFacing ) diffuseColor.rgb = vec3( 0.01 );\nvec3 totalEmissiveRadiance");
  };
  return m;
}
const wheels = (style: CarStyle, make: (r: number) => THREE.BufferGeometry[]) => style.axle.flatMap(x => [-1, 1].flatMap(s => make(style.wheel).map(g => {
  const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute("uv"); if (s < 0) q.rotateY(Math.PI); q.translate(x, style.wheel, s * (curve(style.half)(x) - .115)); return q;
})));
/** Tyres, wheel wells and the dark underbody: everything rubber or in shadow. */
function rubberGeometry(style: CarStyle) {
  const E = style.L / 2;
  const tyres = wheels(style, r => {
    const k = r * .66, tyre = new THREE.LatheGeometry([[k, -.085], [r * .9, -.1], [r * .985, -.085], [r, -.05], [r, .05], [r * .985, .085], [r * .9, .1], [k, .085]].map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2);
    const back = new THREE.CircleGeometry(r * .68, 24).translate(0, 0, .01), well = new THREE.CylinderGeometry(r + .06, r + .06, .34, 28, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 0, -.06);
    // The well is seen from inside.
    const flip = well.toNonIndexed(), p = flip.getAttribute("position"), n = flip.getAttribute("normal");
    for (let i = 0; i < p.count; i += 3) { const v = [p.getX(i), p.getY(i), p.getZ(i)] as const; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, ...v); }
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    return [tyre, back, flip, new THREE.CircleGeometry(r + .06, 28, 0, Math.PI).translate(0, 0, -.2)];
  });
  const under = new THREE.BoxGeometry(2 * E - .5, .16, 1.3).toNonIndexed(); under.deleteAttribute("uv"); under.translate(0, style.sill + .06, 0);
  return mergeGeometries([...tyres, under]);
}
/** The four alloy wheels: rim, five twin spokes, hub and brake disc. */
function rimGeometry(style: CarStyle) {
  return mergeGeometries(wheels(style, r => {
    const k = r * .67, rim = new THREE.LatheGeometry([[k * .9, .03], [k * .94, .07], [k, .088], [k * 1.01, .08]].map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2);
    const spokes = Array.from({ length: 10 }, (_, i) => new THREE.BoxGeometry(k * .8, .026, .028).translate(k * .52, i % 2 ? .014 : -.014, .055).rotateZ(Math.floor(i / 2) * Math.PI * .4 + (i % 2 ? .09 : -.09)));
    return [rim, ...spokes, new THREE.CylinderGeometry(k * .2, k * .24, .04, 20).rotateX(Math.PI / 2).translate(0, 0, .055), new THREE.CylinderGeometry(k * .62, k * .62, .012, 28).rotateX(Math.PI / 2).translate(0, 0, .02)];
  }));
}
export function carModel(name: keyof typeof CAR_STYLES, plate: string) {
  const style = CAR_STYLES[name];
  return { body: shell(style), paint: bodyMaterial(style, plate), rubber: rubberGeometry(style), rims: rimGeometry(style), length: style.L };
}
/** Soft dark pool under a parked car, one metre of texture per car length and width. */
export function contactShadow() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 64;
  const g = c.getContext("2d")!, img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const dx = Math.max(0, Math.abs(x - 63.5) / 64 - .66) / .34, dy = Math.max(0, Math.abs(y - 31.5) / 32 - .5) / .5, d = Math.min(1, Math.hypot(dx, dy));
    img.data[(y * 128 + x) * 4 + 3] = 215 * (1 - d) ** 2 * (1 + 2 * d);
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}
