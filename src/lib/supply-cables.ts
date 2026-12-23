import { CatmullRomCurve3, Vector3 } from 'three';

type P = [number, number, number];
/** The wall (hall half-width, m) the cables run to, and the height of their sockets. */
export const CABLE_WALL = 7, SOCKET_Y = .32;
/** Where the two cables modelled on the robot's back meet the floor, their radius and their way to the wall. */
export const LEADS: { foot: P; r: number; via: [number, number][]; socket: number }[] = [
  { foot: [.0796, 0, .3478], r: .0115, via: [[.1, .62], [.02, 1.25], [-.17, 2.2], [-.05, 3.4], [.13, 4.6], [.06, 5.8]], socket: .1 },
  { foot: [.0264, 0, .4129], r: .0098, via: [[.0, .75], [-.12, 1.35], [-.2, 2.05], [-.22, 3.2], [-.02, 4.5], [-.16, 5.7]], socket: -.1 },
];
/** Centre line of one cable: drawn as a tube, and solid to falling bars. */
export function cableCurve({ foot, r, via, socket }: typeof LEADS[number]): CatmullRomCurve3 {
  const wall = CABLE_WALL - r - .004;
  return new CatmullRomCurve3([
    new Vector3(foot[0], r + .004, foot[2]),
    ...via.map(([x, z]) => new Vector3(x, r, z)),
    new Vector3(socket, r, CABLE_WALL - .35), new Vector3(socket, r + .012, CABLE_WALL - .09), new Vector3(socket, .1, wall),
    new Vector3(socket, SOCKET_Y - .1, wall - .012), new Vector3(socket, SOCKET_Y - .055, CABLE_WALL - .06),
  ], false, 'centripetal');
}
/** Length of the capsules that follow each cable, m: short enough to hug its bends. */
const LINK = .12;
export type CableLink = { a: P; b: P; r: number };
/** Both cables as straight links, end to end. */
export const CABLE_LINKS: CableLink[] = LEADS.flatMap(lead => {
  const curve = cableCurve(lead), n = Math.ceil(curve.getLength() / LINK), points = curve.getSpacedPoints(n);
  return points.slice(1).map((p, i) => ({ a: points[i]!.toArray() as P, b: p.toArray() as P, r: lead.r }));
});
/** Distance over the floor from a point to the nearest cable's surface, m. */
export function cableDistance(x: number, z: number): number {
  let least = Infinity;
  for (const { a, b, r } of CABLE_LINKS) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz;
    const t = l2 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / l2)) : 0;
    least = Math.min(least, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - r);
  }
  return least;
}
