import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import moments from "@/assets/tour-moments.json";
import { stepSim, type Sim } from "@/lib/growth-sim";
import { playMoment, type Moment } from "@/lib/tour-moments";
import { TOUR_AUTOSTART, TOUR_CLEAN, TOUR_FROM, TOUR_STILL } from "@/lib/tour-mode";
import { TOUR_LENGTH, TOUR_OPTIONS, blackAt, cameraAt, shotAt, type TourEvent } from "@/lib/tour-timeline";

const BAKED = moments as unknown as Record<string, Moment>;

/** A soft ring where the tour clicks, so the click reads on film. */
function ring(target: Element) {
  const box = target.getBoundingClientRect(), node = document.createElement("div");
  node.className = "pointer-events-none fixed z-50 size-11 rounded-full border-2 border-white/95 bg-white/20 shadow-lg";
  node.style.left = `${box.left + box.width / 2 - 22}px`; node.style.top = `${box.top + box.height / 2 - 22}px`;
  document.body.appendChild(node);
  node.animate([{ transform: "scale(.4)", opacity: 0 }, { transform: "scale(.75)", opacity: 1, offset: .25 }, { transform: "scale(1.35)", opacity: 0 }],
    { duration: 650, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => node.remove();
}

/** The tour uses the page as a visitor would: it presses the page's own buttons. */
function press(event: TourEvent) {
  const title = document.querySelector<HTMLElement>("[aria-controls=about-the-growth]");
  if (event.type === "about" && !event.open) { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); return; }
  const button = event.type === "about" ? title : document.querySelector<HTMLElement>(`[data-speed="${event.value}"]`);
  if (!button) return;
  if (!TOUR_CLEAN) ring(button);
  button.click();
}

/**
 * Plays the tour (`tour-timeline.ts`). It owns the camera instead of the visitor's controls, and at
 * every cut puts the simulation in the shot's moment, from which the robot and the physics run on
 * live. Inside a phase it cuts straight; from one phase to the next it goes through black.
 */
export default function TourCamera({ sim, shown, paused, onSpeed, onStaged }: {
  sim: Sim;
  /** The curtain is up. */
  shown: boolean;
  /** Holds the simulation still while the tour waits to start. */
  paused: { current: boolean };
  onSpeed: (speed: number) => void;
  /** The opening picture is in place. */
  onStaged: () => void;
}) {
  const camera = useThree(state => state.camera) as THREE.PerspectiveCamera;
  const scene = useThree(state => state.scene), size = useThree(state => state.size);
  const film = useRef({ time: TOUR_FROM % TOUR_LENGTH, shot: -1, playing: false, waited: 0, looped: false, ready: false });
  useEffect(() => { film.current.ready = shown; }, [shown]);
  const target = useMemo(() => new THREE.Vector3(), []);

  // The page as a film set: no pointer, and nothing of the page if the picture is wanted alone.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-tour", "waiting");
    if (TOUR_CLEAN) root.setAttribute("data-tour-clean", "");
    const start = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== " " && event.key !== "Enter") return;
      if (film.current.playing || !film.current.ready) return;
      event.preventDefault(); film.current.playing = true; root.setAttribute("data-tour", "running");
    };
    window.addEventListener("click", start); window.addEventListener("keydown", start);
    return () => {
      window.removeEventListener("click", start); window.removeEventListener("keydown", start);
      for (const name of ["tour", "tour-clean", "tour-shot"]) root.removeAttribute(`data-${name}`);
    };
  }, []);

  // Over the whole page, titles included. Driven by the film's clock, never by the wall clock.
  const black = useMemo(() => document.createElement("div"), []);
  useEffect(() => {
    black.className = "pointer-events-none fixed inset-0 z-[60] bg-black";
    black.style.opacity = "0";
    document.body.appendChild(black);
    return () => black.remove();
  }, [black]);

  // Development only: jump to any second of the tour and hold there, for looking at single frames.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    Object.assign(window, { __tour: (time: number) => Object.assign(film.current, { time, shot: -1, playing: false }) });
    return () => { Reflect.deleteProperty(window, "__tour"); };
  }, []);

  useFrame((_, delta) => {
    const f = film.current, root = document.documentElement, step = Math.min(delta, TOUR_OPTIONS.maxFrameDelta);
    if (!sim.physics) return;
    if (f.playing) { f.time += step; if (f.time >= TOUR_LENGTH) { f.time -= TOUR_LENGTH; f.looped = true; } }
    else if (f.ready) {
      f.waited += step;
      if (TOUR_AUTOSTART && f.waited >= TOUR_OPTIONS.autostartDelay) { f.playing = true; root.setAttribute("data-tour", "running"); }
    }
    paused.current = !f.playing;

    const { index, shot, local } = shotAt(f.time);
    if (index !== f.shot) {
      if (f.shot < 0) onStaged();
      f.shot = index;
      playMoment(sim, BAKED[shot.moment]!);
      // Shadow maps are normally redrawn in turn; after a cut the old shadows must not show for a frame.
      scene.traverse(o => { if ((o as THREE.Light).isLight && o.castShadow) (o as THREE.DirectionalLight).shadow.needsUpdate = true; });
      let speed = shot.speed;
      // Joining a shot part-way (?at=): run it silently up to there.
      if (local > .1) for (let t = 0; t < local; t += 1 / 60) {
        for (const { at, event } of shot.events ?? []) if (event.type === "speed" && t >= at) speed = event.value;
        stepSim(sim, 1 / 60, speed);
      }
      onSpeed(speed);
      root.setAttribute("data-tour-shot", shot.name);
    }
    // The first time round, the opening picture is already on screen: no need to bring it up from black.
    const opening = index === 0 && !f.looped && local < shot.duration / 2;
    black.style.opacity = f.playing && !opening ? String(blackAt(f.time)) : "0";
    if (f.playing) for (const { at, event } of shot.events ?? []) if (local >= at && local - step < at) press(event);

    const view = TOUR_STILL ? { ...TOUR_STILL, bank: 0, fov: shot.fov[0] } : cameraAt(shot, local, size.width / size.height);
    camera.position.set(...view.position);
    camera.lookAt(target.set(...view.target)); camera.rotateZ(-view.bank);
    if (Math.abs(camera.fov - view.fov) > 1e-3) { camera.fov = view.fov; camera.updateProjectionMatrix(); }
  }, -2);
  return null;
}
