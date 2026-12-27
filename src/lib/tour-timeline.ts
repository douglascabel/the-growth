/**
 * The cinematic tour (?tour=1), as data: what is on screen, for how long, and from where. Nothing
 * here draws, so the whole film can be checked by a test. `TourCamera` plays it.
 *
 * World layout, for editing the shots (metres; y is up):
 *   robot     base at (0, 0, 0), reaches about 2 m
 *   tower     (1.1, y, 0); a finished one is 1.32 m tall
 *   2nd tower the one after the fall, at (-1.02, y, -0.42): a new spot each time, this one baked
 *   scatter   the bars wait on the floor around (0.95, 0, 0.8)
 *   hall      walls at x = ±7 and z = ±7, entrance doors in the +z wall; walls 5.6 m, ridge 8.3 m
 *   lamps     two 5 m bars at x = ±2.2, y = 3.9, along z
 * Keep the camera inside |x|, |z| < 6.6 and above y = 0.1, under the lamps, and out of the robot's way.
 */
export type Point = readonly [number, number, number];
/** Moments of the cycle a shot can start from, baked into `src/assets/tour-moments.json`. */
export const MOMENTS = ["chaos", "grip", "place", "rise", "summit", "push", "pull", "fall", "again", "rebuilt"] as const;
export type MomentName = (typeof MOMENTS)[number];
export type TourEvent = { type: "speed"; value: 1 | 2 | 3 | 4 } | { type: "about"; open: boolean };
type Ease = "linear" | "inOut" | "out";

export type Shot = {
  name: string;
  /** The shot opens on this moment of the cycle; the simulation runs on live from there. */
  moment: MomentName;
  /** How the shot opens: a new phase of the cycle through black, a new angle on the same phase with a straight cut. */
  opens: "black" | "cut";
  /** Seconds on screen. */
  duration: number;
  /** Camera positions and, point for point, what it looks at. The curve is flown at an even pace, however its points are spaced. */
  path: Point[];
  aim: Point[];
  /** Lean into the turn, like a drone, in degrees along the path (positive: the picture's right side down). */
  bank?: number[];
  ease: Ease;
  /** Vertical field of view in degrees, from the start to the end of the shot. */
  fov: [number, number];
  /** Playback speed the shot starts at: the one the last click on the page left. */
  speed: 1 | 2 | 3 | 4;
  /** What the tour clicks, at seconds into the shot. */
  events?: { at: number; event: TourEvent }[];
};

export const TOUR_OPTIONS = {
  /** Between two phases, in seconds: down to black, fully black (half on each side of the cut), and up again. */
  black: { out: 0.7, hold: 0.4, in: 0.8 },
  /** With ?autostart=1, wait this long after the scene appears. */
  autostartDelay: 3,
  /** A portrait window sees less to the sides, so the lens opens by this factor. */
  portraitFov: 1.45,
  /** Largest step per frame, so a dropped frame while recording never makes the camera jump. */
  maxFrameDelta: 0.05,
} as const;

export const SHOTS: Shot[] = [
  {
    // From under the roof, once round the robot, down to the gold on the floor.
    name: "1 · Chaos", moment: "chaos", opens: "black", duration: 10, ease: "inOut", fov: [52, 42], speed: 1,
    path: [[5.7, 3.3, 5.6], [1.2, 3.0, 4.9], [-2.6, 2.4, 3.1], [-3.4, 1.8, -0.5], [-1.0, 1.3, -3.2], [2.5, 0.9, -2.4], [3.3, 0.55, 0.3], [2.5, 0.36, 2.0]],
    aim: [[0.2, 1.0, 0], [0.2, 0.9, 0], [0.3, 0.8, 0], [0.4, 0.7, 0.1], [0.5, 0.6, 0.2], [0.6, 0.5, 0.3], [0.7, 0.3, 0.5], [0.75, 0.2, 0.7]],
    bank: [0, 5, 8, 8, 8, 8, 5, 0],
  },
  {
    name: "2 · The grip", moment: "grip", opens: "cut", duration: 4, ease: "inOut", fov: [26, 22], speed: 1,
    path: [[2.35, 0.55, 1.3], [2.2, 0.4, 1.55], [1.95, 0.32, 1.75]],
    aim: [[1.2, 0.13, 0.76], [1.2, 0.12, 0.76], [1.22, 0.18, 0.76]],
  },
  {
    name: "3 · A bar finds its place", moment: "place", opens: "cut", duration: 5, ease: "inOut", fov: [30, 24], speed: 1,
    path: [[2.3, 0.75, 1.1], [2.35, 0.45, 0.6], [2.25, 0.3, -0.1]],
    aim: [[1.08, 0.2, 0.12], [1.08, 0.08, 0.05], [1.09, 0.05, 0]],
  },
  {
    // A climbing half turn while the tower goes up.
    name: "4 · The tower rises", moment: "rise", opens: "cut", duration: 7.5, ease: "inOut", fov: [44, 40], speed: 1,
    path: [[1.9, 0.3, 2.9], [3.5, 0.6, 1.9], [4.1, 1.0, 0], [3.4, 1.4, -1.9], [1.6, 1.8, -2.9]],
    aim: [[0.8, 0.6, 0.1], [0.8, 0.65, 0.05], [0.8, 0.7, 0], [0.8, 0.75, 0], [0.8, 0.8, 0]],
    bank: [-3, -6, -6, -6, -3],
    events: [{ at: 1.2, event: { type: "speed", value: 3 } }],
  },
  {
    // Up the face of the tower and over its top.
    name: "5 · As high as the arm can reach", moment: "summit", opens: "cut", duration: 7, ease: "inOut", fov: [34, 42], speed: 3,
    path: [[2.6, 0.25, 0.9], [2.65, 0.9, 1.1], [2.5, 1.6, 1.4], [2.1, 2.3, 1.8]],
    aim: [[1.1, 0.5, 0], [1.08, 0.95, 0], [1.05, 1.2, 0], [1.0, 1.15, 0]],
    bank: [0, 3, 4, 3],
  },
  {
    name: "6 · A fingertip push", moment: "push", opens: "black", duration: 5.5, ease: "inOut", fov: [27, 22], speed: 3,
    path: [[2.5, 1.35, 1.1], [2.3, 1.1, 0.85], [2.2, 0.95, 0.5]],
    aim: [[1.05, 0.88, 0.14], [1.06, 0.86, 0.12], [1.08, 0.85, 0.08]],
    events: [{ at: 0.9, event: { type: "speed", value: 1 } }],
  },
  {
    name: "7 · Pulled free", moment: "pull", opens: "cut", duration: 7, ease: "inOut", fov: [21, 26], speed: 1,
    path: [[0.2, 1.3, -2.4], [0.7, 1.2, -2.15], [1.15, 1.0, -1.95]],
    aim: [[1.15, 0.86, -0.14], [1.22, 0.84, -0.2], [1.25, 0.7, -0.25]],
  },
  {
    // Low past the foot of the tower as it goes.
    name: "8 · The fall", moment: "fall", opens: "black", duration: 7.5, ease: "inOut", fov: [44, 38], speed: 1,
    path: [[3.4, 0.9, 1.6], [2.9, 0.5, 2.3], [2.0, 0.35, 2.9], [0.9, 0.5, 3.0]],
    aim: [[0.95, 0.8, 0], [0.9, 0.7, 0], [0.85, 0.55, 0.05], [0.8, 0.3, 0.1]],
    bank: [4, 5, 5, 3],
  },
  {
    name: "9 · What is left", moment: "again", opens: "black", duration: 4.5, ease: "inOut", fov: [30, 26], speed: 1,
    path: [[2.6, 0.22, 1.9], [2.2, 0.24, 2.1], [1.7, 0.3, 2.3]],
    aim: [[1.0, 0.1, 0.4], [0.9, 0.12, 0.4], [0.8, 0.14, 0.4]],
  },
  {
    // The next tower stands behind the robot: round it, and away up to where the film began.
    name: "10 · Rebuilt", moment: "rebuilt", opens: "cut", duration: 9.5, ease: "inOut", fov: [36, 52], speed: 1,
    path: [[-1.1, 0.4, -2.5], [-2.9, 0.6, -1.7], [-3.7, 1.2, 0.8], [-2.4, 2.0, 3.5], [1.4, 2.8, 5.2], [5.7, 3.3, 5.6]],
    aim: [[-1.0, 0.25, -0.4], [-0.9, 0.35, -0.35], [-0.6, 0.55, -0.2], [-0.3, 0.75, -0.1], [0.0, 0.9, 0], [0.2, 1.0, 0]],
    bank: [-4, -7, -8, -7, -4, 0],
    events: [{ at: 1.6, event: { type: "about", open: true } }, { at: 8.2, event: { type: "about", open: false } }],
  },
];

/** Length of one loop in seconds. */
export const TOUR_LENGTH = SHOTS.reduce((sum, shot) => sum + shot.duration, 0);
export const shotStart = (index: number): number => SHOTS.slice(0, index).reduce((sum, shot) => sum + shot.duration, 0);

/** The shot on screen `time` seconds into the tour, and how far into it we are. */
export function shotAt(time: number): { index: number; shot: Shot; local: number } {
  let t = ((time % TOUR_LENGTH) + TOUR_LENGTH) % TOUR_LENGTH;
  for (const [index, shot] of SHOTS.entries()) {
    if (t < shot.duration) return { index, shot, local: t };
    t -= shot.duration;
  }
  return { index: 0, shot: SHOTS[0]!, local: 0 };
}

/** How black the screen is, 0 to 1, at this time of the tour. */
export function blackAt(time: number): number {
  const { index, shot, local } = shotAt(time), { out, hold, in: rise } = TOUR_OPTIONS.black, next = SHOTS[(index + 1) % SHOTS.length]!;
  const smooth = (x: number) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };
  return Math.max(
    shot.opens === "black" ? 1 - smooth((local - hold / 2) / rise) : 0,
    next.opens === "black" ? 1 - smooth((shot.duration - local - hold / 2) / out) : 0,
  );
}

const EASE: Record<Ease, (u: number) => number> = {
  linear: u => u,
  // Gentle at both ends but never at rest: a move already under way when the picture cuts in.
  inOut: u => 0.45 * u + 0.55 * (u * u * (3 - 2 * u)),
  out: u => 1 - (1 - u) ** 2,
};

/** A uniform Catmull-Rom curve through the points, `u` from 0 to 1. */
function along(points: readonly (readonly number[])[], u: number): number[] {
  const last = points.length - 1, x = Math.min(Math.max(u, 0), 1) * last, i = Math.min(Math.floor(x), last - 1), t = x - i;
  const at = (k: number, axis: number): number => {
    // Ends continue the way they were heading, so the curve does not slow into them.
    if (k < 0) return 2 * points[0]![axis]! - points[1]![axis]!;
    if (k > last) return 2 * points[last]![axis]! - points[last - 1]![axis]!;
    return points[k]![axis]!;
  };
  return points[0]!.map((_, axis) => {
    const a = at(i - 1, axis), b = at(i, axis), c = at(i + 1, axis), d = at(i + 2, axis);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  });
}

/** Length of a shot's path up to each of STEPS + 1 even steps along its curve. */
const STEPS = 200, lengths = new WeakMap<Shot, number[]>();
/** The curve parameter at which `share` of the path's length is behind the camera. */
function evenPace(shot: Shot, share: number): number {
  let table = lengths.get(shot);
  if (!table) {
    table = [0]; let last = along(shot.path, 0);
    for (let i = 1; i <= STEPS; i++) { const p = along(shot.path, i / STEPS); table.push(table[i - 1]! + Math.hypot(...p.map((v, k) => v - last[k]!))); last = p; }
    lengths.set(shot, table);
  }
  const want = share * table[STEPS]!, i = Math.min(Math.max(table.findIndex(v => v >= want), 1), STEPS), from = table[i - 1]!, to = table[i]!;
  return (i - 1 + (to > from ? (want - from) / (to - from) : 0)) / STEPS;
}

/** Where the camera is, what it looks at, how it leans and through which lens, `local` seconds into a shot. */
export function cameraAt(shot: Shot, local: number, aspect: number) {
  const u = EASE[shot.ease](Math.min(Math.max(local / shot.duration, 0), 1)), x = evenPace(shot, u);
  const fov = (shot.fov[0] + (shot.fov[1] - shot.fov[0]) * u) * (aspect < 1 ? TOUR_OPTIONS.portraitFov : 1);
  type Triple = [number, number, number];
  const bank = shot.bank ? along(shot.bank.map(v => [v]), x)[0]! * Math.PI / 180 : 0;
  return { position: along(shot.path, x) as Triple, target: along(shot.aim, x) as Triple, bank, fov };
}
