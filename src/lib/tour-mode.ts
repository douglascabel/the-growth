import type { Point } from "./tour-timeline";

/**
 * The cinematic tour, for filming the page. It exists only with ?tour=1 in the address: without it
 * none of its code or data is downloaded.
 *
 *   ?tour=1              hold the opening picture until a click or the space bar, then play, in a loop
 *   ?tour=1&autostart=1  start by itself, for scripted recording
 *   ?tour=1&clean=1      the picture alone: no title, buttons or clicks
 *   ?tour=1&at=31        start this many seconds in, to work on one shot
 *   ?tour=1&shot=x,y,z,tx,ty,tz   hold the camera at (x, y, z), looking at (tx, ty, tz)
 */
const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
export const TOUR = params.get("tour") === "1";
export const TOUR_AUTOSTART = TOUR && params.get("autostart") === "1";
export const TOUR_CLEAN = TOUR && params.get("clean") === "1";
export const TOUR_FROM = TOUR ? Math.max(0, Number(params.get("at")) || 0) : 0;

function parseShot(value: string | null): { position: Point; target: Point } | null {
  const [x, y, z, tx, ty, tz, ...rest] = value?.split(",").map(Number) ?? [];
  if (rest.length || [x, y, z, tx, ty, tz].some(n => !Number.isFinite(n))) return null;
  return { position: [x!, y!, z!], target: [tx!, ty!, tz!] };
}
export const TOUR_STILL = TOUR ? parseShot(params.get("shot")) : null;
