import type { Camera } from "three";
import { BAR, ROBOT_BASE, GRIPPER_OPEN_HALF_GAP, type Impact, type Joints, type Sim, type Vec } from "./growth-sim";

/**
 * The installation's sound, made on the spot from what happens in it: servo motors that sing with
 * the speed of each axis, bars that ring when they strike each other and thud on the cement, the
 * scrape of a bar sliding out of the stack. Everything has a place in the hall and shares its echo.
 */

const AXES = ["yaw", "shoulder", "elbow", "forearm", "wrist", "roll"] as const;
/** Per axis: lowest pitch (Hz), pitch per rad/s, loudness. Big motors at the base, small quick ones in the wrist. */
const MOTORS = [[82, 300, 1], [74, 320, 1], [96, 330, .85], [150, 250, .4], [165, 260, .4], [185, 210, .32]] as const;
/** Pitch and loudness (0..1) of one axis's motor at a joint speed (rad/s). Fast playback is reined in. */
export function motorTone(axis: number, speed: number): { pitch: number; level: number } {
  const [low, rise, loud] = MOTORS[axis]!, w = Math.abs(speed) / (1 + Math.abs(speed) / 4);
  return { pitch: low + rise * w, level: w < .004 ? 0 : loud * Math.min(1, w) ** .6 };
}
/** Loudness and brightness (low-pass, Hz) of a blow: a tap is soft and dull, a fall loud and clear. */
export function blowTone(speed: number): { gain: number; cutoff: number } {
  return { gain: Math.min(1, (speed / 4) ** 1.15), cutoff: Math.min(15000, 1400 + 3200 * speed) };
}

type Partial = readonly [hz: number, level: number, decay: number];
/** A short solid gold bar: a few high, quickly dying bending modes over a heavy knock. Dull beside steel. */
const GOLD: Partial[] = [[410, .5, .03], [1480, .8, .085], [2390, 1, .11], [3870, .55, .06], [5630, .3, .035], [7900, .14, .02]];
const CEMENT: Partial[] = [[68, 1.5, .07], [131, 1, .05], [247, .5, .035], [1480, .13, .035], [2390, .12, .04]];
const VARIANTS = 6, MAX_BLOWS = 28, BLOWS_PER_FRAME = 6;

/** One recorded-as-if blow: decaying partials, each detuned a little, and the grit of the contact itself. */
export function strike(partials: Partial[], rate: number, grit: number, gritDecay: number, random = Math.random): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(rate * .7));
  for (const [hz, level, decay] of partials) {
    const w = 2 * Math.PI * hz * (1 + (random() - .5) * .06) / rate, a = level * (.6 + .8 * random()), phase = random() * 6.28, k = 1 / (decay * rate);
    for (let i = 0; i < out.length; i++) out[i]! += a * Math.sin(w * i + phase) * Math.exp(-i * k);
  }
  let dull = 0;
  for (let i = 0; i < out.length; i++) { dull += (random() * 2 - 1 - dull) * .5; out[i]! += grit * dull * Math.exp(-i / (gritDecay * rate)); }
  // The first half millisecond is eased in, the last tenth of a second out, so no blow clicks.
  const ease = rate * .0005, tail = rate * .1;
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i]! *= Math.min(1, i / ease, (out.length - i) / tail); peak = Math.max(peak, Math.abs(out[i]!)); }
  for (let i = 0; i < out.length; i++) out[i]! /= peak;
  return out;
}

/** The hall's echo: plaster and cement, 14 m square, the sound gone after about a second and a half. */
function hallEcho(context: BaseAudioContext) {
  const rate = context.sampleRate, buffer = context.createBuffer(2, Math.round(rate * 1.7), rate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, open = Math.exp(-2.6 * t); // high notes die first
      soft += (Math.random() * 2 - 1 - soft) * (.12 + .6 * open);
      data[i] = t < .012 ? 0 : soft * Math.exp(-4.6 * t);
    }
    for (const at of [.017, .023, .031, .041, .048]) data[Math.round((at + c * .0013) * rate)]! += .7 * (1 - at * 12);
  }
  return buffer;
}

export type Soundscape = {
  start: () => void; stop: () => void; close: () => void;
  impact: (hit: Impact) => void;
  update: (sim: Sim, dt: number, camera: Camera) => void;
};

/** Builds the instrument inside any audio context, so it can also be rendered offline for checks. */
export function buildSoundscape(context: BaseAudioContext) {
  const rate = context.sampleRate;
  const gain = (value: number, to?: AudioNode) => { const node = context.createGain(); node.gain.value = value; if (to) node.connect(to); return node; };
  const filter = (type: BiquadFilterType, hz: number, q = .7) => { const node = context.createBiquadFilter(); node.type = type; node.frequency.value = hz; node.Q.value = q; return node; };
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -14; limiter.ratio.value = 6; limiter.attack.value = .002; limiter.release.value = .18;
  // Lifted to a comfortable level, then bent softly under full scale: a collapse is loud but never crackles.
  const lift = gain(2.4), ceiling = context.createWaveShaper(), master = gain(0);
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => .95 * Math.tanh(i / 1024 - 1) / Math.tanh(1));
  limiter.connect(lift).connect(ceiling).connect(master).connect(context.destination);
  const echo = context.createConvolver();
  echo.buffer = hallEcho(context);
  const wet = gain(.32, echo);
  echo.connect(limiter);
  /** A spot in the hall that sound can come from. */
  const place = () => {
    const node = context.createPanner();
    node.panningModel = "equalpower"; node.distanceModel = "inverse"; node.refDistance = 2.2; node.rolloffFactor = .8;
    node.connect(limiter); node.connect(wet);
    return node;
  };
  const move = (node: PannerNode, p: Vec) => {
    if (node.positionX) { node.positionX.value = p[0]; node.positionY.value = p[1]; node.positionZ.value = p[2]; } else node.setPosition(...p);
  };

  const noise = context.createBuffer(1, rate * 2, rate), grains = noise.getChannelData(0);
  for (let i = 0; i < grains.length; i++) grains[i] = Math.random() * 2 - 1;
  const hiss = context.createBufferSource();
  hiss.buffer = noise; hiss.loop = true; hiss.start();
  const wave = (type: OscillatorType, to: AudioNode) => { const node = context.createOscillator(); node.type = type; node.connect(to); node.start(); return node; };

  // The robot: a whine and its overtone per axis, gear rush, and the faint hum of drives holding it up.
  const robotAt = place(), casing = filter("lowpass", 3200, .5), robot = gain(.3, casing);
  casing.connect(robotAt); // heard through its cast housing
  move(robotAt, [ROBOT_BASE.x, 1, ROBOT_BASE.z]);
  const motors = MOTORS.map(([low]) => {
    const out = gain(0, robot), body = filter("lowpass", 900, 1);
    body.connect(out);
    const whine = wave("sawtooth", gain(.32, body)), over = wave("sine", gain(.22, out)), rush = filter("bandpass", low * 5, 1.2);
    hiss.connect(rush); rush.connect(gain(.22, out));
    return { out, body, whine, over, rush };
  });
  const hum = filter("lowpass", 220);
  hum.connect(gain(.05, robot));
  wave("triangle", hum).frequency.value = 50; wave("triangle", hum).frequency.value = 100.4;

  // A bar sliding along the stack.
  const scrapeAt = place(), scrape = gain(0, scrapeAt), rasp = filter("bandpass", 1900, .8);
  hiss.connect(rasp).connect(scrape);

  const toBuffer = (data: Float32Array<ArrayBuffer>) => { const buffer = context.createBuffer(1, data.length, rate); buffer.copyToChannel(data, 0); return buffer; };
  const blows = {
    bar: Array.from({ length: VARIANTS }, () => toBuffer(strike(GOLD, rate, .9, .004))),
    floor: Array.from({ length: VARIANTS }, () => toBuffer(strike(CEMENT, rate, 1.6, .014))),
  };
  let live = 0;
  const waiting: Impact[] = [];
  const strikeNow = ({ p, speed, on }: Impact) => {
    if (live >= MAX_BLOWS) return;
    const { gain: loud, cutoff } = blowTone(speed), source = context.createBufferSource(), tone = filter("lowpass", cutoff), level = gain(loud * (on === "bar" ? .6 : 1.25)), at = place();
    source.buffer = blows[on][Math.floor(Math.random() * VARIANTS)]!;
    source.playbackRate.value = .86 + Math.random() * .28;
    move(at, p);
    source.connect(tone).connect(level).connect(at);
    live++;
    source.onended = () => { live--; at.disconnect(); };
    source.start();
  };

  let joints: Joints | undefined, bar: { i: number; p: Vec } | undefined, jaw: number | undefined, jawMoving = false;
  const glide = (param: AudioParam, value: number, time = .035) => param.setTargetAtTime(value, context.currentTime, time);
  return {
    master, limiter,
    impact(hit: Impact) { waiting.push(hit); },
    forget() { joints = bar = jaw = undefined; jawMoving = false; waiting.length = 0; },
    update(sim: Sim, dt: number, camera: Camera) {
      if (dt <= 0) return;
      const step = Math.min(dt, .05), ear = camera.matrixWorld.elements, listener = context.listener;
      const [x, y, z, fx, fy, fz, ux, uy, uz] = [ear[12]!, ear[13]!, ear[14]!, -ear[8]!, -ear[9]!, -ear[10]!, ear[4]!, ear[5]!, ear[6]!];
      if (listener.positionX) {
        listener.positionX.value = x; listener.positionY.value = y; listener.positionZ.value = z;
        listener.forwardX.value = fx; listener.forwardY.value = fy; listener.forwardZ.value = fz;
        listener.upX.value = ux; listener.upY.value = uy; listener.upZ.value = uz;
      } else { listener.setPosition(x, y, z); listener.setOrientation(fx, fy, fz, ux, uy, uz); }

      const now = sim.joints;
      motors.forEach((motor, i) => {
        const axis = AXES[i]!, turned = now && joints ? now[axis] - joints[axis] : 0;
        // Angles may wrap a full turn between frames; that is bookkeeping, not motion.
        const { pitch, level } = motorTone(i, Math.atan2(Math.sin(turned), Math.cos(turned)) / step);
        glide(motor.out.gain, level);
        if (!level) return; // let it fade at the pitch it had
        glide(motor.whine.frequency, pitch); glide(motor.over.frequency, pitch * 4.03);
        glide(motor.body.frequency, 500 + pitch * 2); glide(motor.rush.frequency, 300 + pitch * 5);
      });
      joints = now && { ...now };

      const held = sim.bars[sim.active], sliding = held && (sim.pushing || sim.phase === "remove" && sim.carry && held.inTower && Math.hypot(held.p[0] - sim.tower.x, held.p[2] - sim.tower.z) < BAR.L * 1.15);
      const travel = sliding && bar?.i === sim.active ? Math.hypot(held.p[0] - bar.p[0], held.p[1] - bar.p[1], held.p[2] - bar.p[2]) / step : 0;
      glide(scrape.gain, travel > .004 ? .5 * Math.min(1, travel / .25) ** .7 : 0, .02);
      if (sliding) move(scrapeAt, held.p);
      bar = held && { i: sim.active, p: [...held.p] };

      // The jaws meet the bar, or their open stop.
      const moving = jaw !== undefined && Math.abs(sim.jaw - jaw) > 1e-6;
      if (jawMoving && !moving) waiting.push({ p: [...sim.tool], speed: sim.jaw >= GRIPPER_OPEN_HALF_GAP - 1e-6 ? .3 : .6, on: "bar" });
      jaw = sim.jaw; jawMoving = moving;

      waiting.sort((a, b) => b.speed - a.speed).slice(0, BLOWS_PER_FRAME).forEach(strikeNow);
      waiting.length = 0;
    },
  };
}

/** The visitor's sound, or null where the browser has none. Call from a click: browsers insist. */
export function createSoundscape(): Soundscape | null {
  if (typeof AudioContext === "undefined") return null;
  const context = new AudioContext(), scene = buildSoundscape(context);
  // On iPhones, play like music rather than fall silent with the ringer switch: the visitor asked for it.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  let on = false, pause: ReturnType<typeof setTimeout> | undefined;
  const fade = (to: number) => { scene.master.gain.cancelScheduledValues(context.currentTime); scene.master.gain.setTargetAtTime(to, context.currentTime, .08); };
  // The scene stands still in a hidden tab, so its motors must not drone on.
  const sync = () => {
    clearTimeout(pause);
    if (on && !document.hidden) { scene.forget(); void context.resume(); fade(1); }
    else { fade(0); pause = setTimeout(() => { void context.suspend(); }, 400); }
  };
  document.addEventListener("visibilitychange", sync);
  return {
    start() { on = true; sync(); },
    stop() { on = false; sync(); },
    close() { clearTimeout(pause); document.removeEventListener("visibilitychange", sync); void context.close(); },
    impact: scene.impact, update: scene.update,
  };
}
