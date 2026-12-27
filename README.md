# The Growth

**An installation by Filipe Vilas-Boas & Douglas Cabel**

[![A robot arm beside its tower of gold bars in a Paris gallery](public/preview.jpg)](https://the-growth-sigma.vercel.app)

**[See it live →](https://the-growth-sigma.vercel.app)**

The Growth is a sculptural installation in which a robot grasps gold bars to build a potentially infinite tower. Like a modern-day Sisyphus, the mechanism reproduces a sculptural readymade on a loop, one whose balance declines as its height progresses, progress that is in fact no progress at all, since the enterprise inexorably collapses. Before our eyes, the work rises, falls, and renews itself like a game of “Billionaire’s Jenga” played in solo mode by the robot, with Eros and Thanatos summoned as spectators to the match.

As ludic as it is Luddite, the work invites us, not without humor, to interrogate the myth of infinite growth at the very moment when the advanced automation of our economies and societies raises serious questions about the validity of our social contract. A constructed and cautionary illustration of the process of capital accumulation, this sculptural staging brings to completion, through the means of the digital revolution, a movement begun with the Industrial Revolution.

## In the browser

This repository holds the real-time 3D version of the installation. Visitors walk their gaze around the piece while it plays:

- **Drag** to orbit, **scroll or pinch** to zoom.
- **1x to 4x** speeds up the robot. Falling bars always obey real time.
- **Hover or tap the title** to read about the work.

The cycle never repeats exactly:

1. **Gather.** The robot picks bars from the scatter on the floor, turning each one stamp up.
2. **Build.** It stacks them three by three, each layer crossing the last, as high as its arm can reach.
3. **Undo.** It pushes a bar out of the tower with a fingertip, pulls it from the other side and lets it drop.
4. **Collapse.** The tower gives way, and the robot starts again from the bars where they fell.

### Filming it

Add `?tour=1` to the address for a cinematic tour of about a minute, made to be recorded from the screen: ten shots edited back to back, from a drone flight over the chaos, through close-ups of the building and the taking apart, to the fall and the next tower, in a loop. Inside a phase it cuts straight; from one phase to the next it fades through black. The robot and the physics run live in every shot.

| Address | What it does |
|---|---|
| `?tour=1` | Holds the opening picture until a click or the space bar, so the recording can be started first |
| `?tour=1&autostart=1` | Starts by itself after 3 seconds |
| `?tour=1&clean=1` | The picture alone: no title, buttons, clicks or prompt |
| `?tour=1&at=31` | Starts 31 seconds in, to work on one shot |
| `?tour=1&shot=x,y,z,tx,ty,tz` | Holds the camera at one point, looking at another |

The mouse pointer is hidden, and quality does not adapt while it plays: record on a machine that runs the page smoothly. Shots, lengths and clicks are at the top of `src/lib/tour-timeline.ts`.

## How it works

| | |
|---|---|
| Robot | KUKA KR 16 R2010 with a lever gripper, at 1:1 scale, driven by six-axis inverse kinematics |
| Gold bars | 96 bars of 155 × 62 × 41 mm and 12 kg each |
| Physics | [Rapier](https://rapier.rs), a rigid-body engine: stacking, pushes, falls and collapse are simulated, not animated, and falling gold strikes the robot |
| Setting | A 14 m gallery hall with arched steel windows on a modelled Paris street |
| Rendering | [three.js](https://threejs.org) through [React Three Fiber](https://r3f.docs.pmnd.rs), with quality that adapts to the device |
| Application | React 19, TanStack Start, Tailwind CSS, Vite, TypeScript |
| Hosting | Vercel, which deploys every push to `main` |

### Where things are

| Path | Contents |
|---|---|
| `src/lib/growth-sim.ts` | The choreography: what the robot does next, and how it moves |
| `src/lib/growth-physics.ts` | The physical world: bars, floor, tower and robot contacts |
| `src/lib/robot-kinematics.ts` | The arm's joints and dimensions |
| `src/components/GrowthScene.tsx` | The 3D scene, its light and its camera |
| `src/components/GalleryRoom.tsx`, `ParisStreet.tsx` | The hall and the street outside |
| `src/components/TourCamera.tsx`, `src/lib/tour-timeline.ts` | The cinematic tour: its player and its shots |
| `src/components/TitleCard.tsx` | The title and the text about the work |
| `src/assets` | Models and textures the site loads |
| `public/models` | The original models, which the site does not load |
| `scripts` | Tools that prepare models, textures and the tour's moments |

[AGENTS.md](AGENTS.md) records the design decisions in detail.

## Development

You need [Bun](https://bun.sh).

```sh
git clone https://github.com/douglascabel/the-growth.git
cd the-growth
bun install
bun run dev
```

| Command | Purpose |
|---|---|
| `bun run dev` | Start the local site |
| `bun run test` | Run the tests, including full physics runs (several minutes) |
| `bun run build` | Build for production |

## Credits

Concept and artwork: Filipe Vilas-Boas & Douglas Cabel. KUKA is a trademark of KUKA AG, which is not affiliated with this work.

The cement floor is based on ["Brushed Concrete"](https://polyhaven.com/a/brushed_concrete), a photographic scan by Dario Barresi and Dimitrios Savva for Poly Haven (CC0).
