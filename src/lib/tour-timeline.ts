/**
 * The cinematic tour (?tour=1), as data: what is on screen, for how long, and from where. Nothing
 * here draws, so the whole film can be checked by a test. `TourCamera` plays it.
 *
 * World layout, for editing the shots (metres; y is up):
 *   robot     base at (0, 0, 0), reaches about 2 m
 *   tower     (1.1, y, 0); a finished one is 1.32 m tall
 *   scatter   the bars wait on the floor around (0.95, 0, 0.8)
 *   hall      walls at x = ±7 and z = ±7, entrance doors in the +z wall; walls 5.6 m, ridge 8.3 m
 * Keep the camera inside |x|, |z| < 6.6 and above y = 0.1, and out of the robot's way.
 */
export type Point = readonly [number, number, number];
/** Moments of the cycle a shot can start from, baked into `src/assets/tour-moments.json`. */
export const MOMENTS = ["gather", "place", "rise", "summit", "push", "pull", "fall", "again"] as const;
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
  /** Camera positions and the points it looks at, travelled as two smooth curves. */
  path: Point[];
  aim: Point[];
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
    name: "1 · The hall", moment: "gather", opens: "black", duration: 8, ease: "inOut", fov: [40, 38], speed: 1,
    path: [[5.6, 1.15, 5.4], [4.4, 1.2, 4.3], [3.3, 1.05, 3.1]],
    aim: [[0.3, 1.35, 0], [0.45, 1.0, 0.1], [0.65, 0.7, 0.25]],
  },
  {
    name: "2 · A bar finds its place", moment: "place", opens: "cut", duration: 7, ease: "inOut", fov: [34, 32], speed: 1,
    path: [[2.35, 0.62, 1.25], [2.45, 0.5, 0.75], [2.4, 0.42, 0.25]],
    aim: [[1.05, 0.3, 0.1], [1.08, 0.2, 0.02], [1.08, 0.16, 0]],
  },
  {
    name: "3 · The tower rises", moment: "rise", opens: "cut", duration: 7.5, ease: "inOut", fov: [38, 38], speed: 1,
    path: [[3.3, 0.7, -1.5], [3.6, 0.95, -0.4], [3.4, 1.2, 0.8]],
    aim: [[0.75, 0.6, 0.1], [0.75, 0.62, 0.1], [0.75, 0.66, 0.15]],
    events: [{ at: 1.2, event: { type: "speed", value: 3 } }],
  },
  {
    name: "4 · As high as the arm can reach", moment: "summit", opens: "cut", duration: 7, ease: "inOut", fov: [36, 40], speed: 3,
    path: [[2.75, 1.0, 1.7], [2.7, 1.6, 1.5], [2.45, 2.15, 1.25]],
    aim: [[0.95, 1.05, 0], [1.0, 1.15, 0], [1.02, 1.1, 0]],
  },
  {
    name: "5 · A fingertip push", moment: "push", opens: "black", duration: 6.5, ease: "inOut", fov: [30, 28], speed: 3,
    path: [[2.35, 1.2, 0.95], [2.3, 1.08, 0.8], [2.25, 1.0, 0.6]],
    aim: [[1.05, 0.88, 0.14], [1.06, 0.86, 0.12], [1.08, 0.85, 0.08]],
    events: [{ at: 0.9, event: { type: "speed", value: 1 } }],
  },
  {
    name: "6 · Pulled free", moment: "pull", opens: "cut", duration: 8, ease: "inOut", fov: [36, 38], speed: 1,
    path: [[2.9, 1.05, -1.5], [3.05, 0.85, -1.2], [3.1, 0.7, -0.85]],
    aim: [[1.15, 0.8, 0], [1.2, 0.72, -0.05], [1.3, 0.5, -0.15]],
  },
  {
    name: "7 · The fall", moment: "fall", opens: "black", duration: 9, ease: "inOut", fov: [40, 38], speed: 1,
    path: [[2.1, 0.5, 2.85], [1.75, 0.48, 2.75], [1.3, 0.62, 2.65]],
    aim: [[0.85, 0.74, 0], [0.78, 0.6, 0.05], [0.7, 0.38, 0.1]],
  },
  {
    name: "8 · And again", moment: "again", opens: "black", duration: 9.5, ease: "inOut", fov: [38, 40], speed: 1,
    path: [[2.3, 0.7, 2.9], [3.7, 0.95, 4.1], [5.6, 1.15, 5.4]],
    aim: [[0.6, 0.45, 0.1], [0.45, 0.95, 0.05], [0.3, 1.35, 0]],
    events: [{ at: 1.2, event: { type: "about", open: true } }, { at: 8, event: { type: "about", open: false } }],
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
function along(points: Point[], u: number): [number, number, number] {
  const last = points.length - 1, x = Math.min(Math.max(u, 0), 1) * last, i = Math.min(Math.floor(x), last - 1), t = x - i;
  const at = (k: number, axis: number): number => {
    // Ends continue the way they were heading, so the curve does not slow into them.
    if (k < 0) return 2 * points[0]![axis]! - points[1]![axis]!;
    if (k > last) return 2 * points[last]![axis]! - points[last - 1]![axis]!;
    return points[k]![axis]!;
  };
  return [0, 1, 2].map(axis => {
    const a = at(i - 1, axis), b = at(i, axis), c = at(i + 1, axis), d = at(i + 2, axis);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }) as [number, number, number];
}

/** Where the camera is, what it looks at and through which lens, `local` seconds into a shot. */
export function cameraAt(shot: Shot, local: number, aspect: number) {
  const u = EASE[shot.ease](Math.min(Math.max(local / shot.duration, 0), 1));
  const fov = (shot.fov[0] + (shot.fov[1] - shot.fov[0]) * u) * (aspect < 1 ? TOUR_OPTIONS.portraitFov : 1);
  return { position: along(shot.path, u), target: along(shot.aim, u), fov };
}
