<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Scene architecture
- Keep placement and robot scaling in the pure growth-sim module so IK and rendering use the same coordinate transform.
- Normalize a cloned supplied STL once to BAR dimensions and share it through instancing for tower and feeder bars to avoid redundant geometry and draw calls.
- Development-only window.__growth exposes state and sim(seconds); #growth[data-scene-ready] is set after loaded artwork draws, enabling reproducible scene checks.
- Use Rapier in a browser-initialized dynamics adapter with metre-scaled contact tolerances; keep choreography and eligibility rules independent of rendering so Jenga collapse is physical and testable.
- A fall during deconstruction does not end the cycle: once settled, `retireFallenBars` keeps bars still square on their slot and carried from below, and the Jenga goes on until fewer than `MIN_STANDING` stand. Only then (or after a fall during construction) is a new tower started.
- Model the gallery as navigable geometry, not a photo backdrop: `GalleryRoom` is a 14 m hall in metres (arched steel windows cut through every wall, a glazed double entrance door in the front wall, linear pendants and a spot track as the room's artificial light, skylights in the pitched roof, matte cement slab from `scripts/bake-cement.py`, the robot's supply cables running to wall sockets in `SupplyCables`, their route in the pure `supply-cables.ts` that also makes them solid in Rapier and keeps bars from being turned over on them) and `ParisStreet` the street outside (Haussmann terraces modelled in `haussmann.ts`, one mesh per material and terrace with baked shade in vertex colours; leaf-card plane trees; lanterns; lofted cars from `parked-cars.ts`, instanced per model, whose livery sheet carries paint mask, roughness and metalness). Surfaces come from seeded procedural maps in `procedural-textures.ts`. The orbit stays inside the hall.
- Lighting: a shadow-casting sun through the windows, one shadow-casting key spot on a truss, drei `Sky`, and `HallReflections`: the hall is photographed into a cube map (three bounces, without robot and bars) that lights and is mirrored by everything indoors, while the street keeps `src/assets/city.exr`. One post chain (N8AO, bloom, ACES tone mapping, SMAA) on a 4x multisampled buffer; keep both kinds of anti-aliasing in every quality tier. The renderer itself does no tone mapping. `ShadowPacer` redraws the two shadow maps on alternate frames. Quality tiers (pixel ratio, shadow map size, AO/bloom) start lower on Safari and mobile and adapt through drei `PerformanceMonitor`.
- Derive tower height from the shared rig reach envelope; preserve bar identity and dynamic poses across collapse/recovery, so new towers reuse the actual pile.
- Normalize supplied lingots through one helper shared with the convex physics hull; the source positive Y face is the embossed top.
- The rendered bar is an exact rounded, tapered box (`lingotGeometry`): polished gold shows the slightest crumple of a decimated scan as dark facets. `scripts/bake-gold-bar.mjs` bakes, from the detailed `public/models/gold-bar/gold-bar.glb`, the stamped "1000g / FINE GOLD / 999.9" and logo as relief (bump) and cavity (AO) maps on UV set 1; the tiling wear maps use box-projected UV set 0. Re-run the script if the source bar changes; never decimate the stamping into geometry.
- Tower construction is fully dynamic with inset cuboid contacts; the tapered artwork remains visual geometry because its narrow top cannot support the requested tall three-bar pattern reliably.
- Use pure robot-kinematics capsule poses from the KR 16 R2010 GLB pivot hierarchy for articulated Rapier contacts. The planner, though, checks the machine's true outline (`ARM`, measured on the GLB: the upper arm runs 20 cm beside the centre line): `armInTower` guards picks, turning spots and extraction legs, and `clearPath` routes every point-to-point move over the standing tower or tucked between it and the robot. Bars the finished tower will screen are fetched first. Bars standing in the tower have their own collision group: neither the arm nor a held (kinematic) bar may touch them, since a scripted path pushes with infinite force and squashes the stack into the slab. The only robot contact with the stack is a fingertip push on the selected bar.
- Drive the robot by its authored node names (A1–A6, `robot contact surface`, the gripper levers). Its lever gripper is scaled by `GRIPPER_SCALE` so the open pads clear a bar; the pure `jawPose` sets both rendered levers and physical fingers from the shared `sim.jaw`.
- End-grip bars, set them down `NUDGE` beyond their neighbours' ends and slide them home with the leading closed fingertip, so fingers never enter a neighbour. There is no hidden push tab: every push is a real finger capsule contact. The selected bar uses slide friction only while pushed, carried or being extracted.
- The tower stands turned 45 deg to the line from the robot (`towerYaw`, derived from its position; use `layerYaw`/`slotAxis`, never world axes). Square on, bars pointing at the robot can never be worked. Turned, bars of both axes have a near end to push and a far end to pull; `planRemoval` favours the other axis than the last bar's.
- Deconstruction is a horizontal-hand push of a bar with a free lane beside it (outer bars, or a middle bar once a neighbour is gone), a crossing over the tower top, a grip of the protruding end from the opposite side, a straight pull and a drop to the floor. The pulling hand may tilt down up to 60 deg about its jaw axis (`PULL_TILTS`); each leg is checked for reach and arm clearance (`clearLeg`). Bars are never restacked on top.
- IK is six-axis (A4 forearm roll, A5, A6 flange roll) driven by `toolYaw`, `toolTilt` and `toolRoll`; renderer and Rapier contacts both use it. Pass the previous wrist pose so the solution stays on one branch through the wrist singularity.
- Keep A5 within -125 deg / +100 deg: past that the scaled gripper meets the forearm housing. Free moves use `freePose` (tool out from the robot, tilted down) and never swing the tool through the robot side.
- Grips match the bar's real pose (`gripPlan`): the tool comes down its most upward face, leaning about the jaw axis only to avoid the wrist singularity, and the bar is then held rigidly (`hold`), so it turns only with the wrist. The grip is chosen once per pick (`source.grip`), preferring bars the open hand fits around (`handOverlap`): a scripted hand has unlimited force and would press a neighbour into the slab, so when no clear grip or turning spot exists (`sim.handClear` false) it does not touch loose bars. A held bar follows the exact hand frame (`exactToolAngles`); the jaw-symmetric `toolAngles` is only for choosing an empty hand's pose, otherwise the bar flips half a turn in one frame.
- Free-space moves are point-to-point (`Key.ptp`): the joints are interpolated from the arm's actual pose to the bent-down IK solution and `forwardKinematics` gives the tool, so no axis spins or crawls through the wrist singularity. Contact work (descending onto a bar, pushes, pulls, the tower crossing) stays Cartesian; long Cartesian travel swings round the base (`pathPose`). The renderer draws `sim.joints` as commanded.
- Every bar goes into the tower stamped face up: side-lying bars are turned stamp-up in the air and let go just above clear floor (`turnActive`); upside-down bars are laid on their slanted flank first. Do not tip bars with a fingertip: on its flank a bar is too low to tip at 0.5 friction, and the finger presses it into the floor. Placing a bar as found is the last resort.
- Playback speed scales only the robot's clock (`stepSim(s, dt, speed)`); Rapier always steps in real time. Work on the stack runs at true pace at any speed: fingertip pushes, and in construction everything from releasing a bar on the tower to backing off after pushing it home, so the stack settles between bars.
- Motion is paced, not time-sliced: each move's duration comes from tool speed and every axis's speed sampled along its path (`Pace`: TRAVEL, APPROACH, CAREFUL, PUSH, PULL, DWELL). Move times are fixed once per cycle so the arm never skips.
- Hide the authored arrow meshes `Clamp.lever` and `A6-Lever` and the raised axis markers `TXT-A1` to `TXTA6`; they are annotations, not hardware.
- Idle gold (`gold-stock.ts`, drawn by `GoldStock`) is static dressing without physics: keep it past the robot's reach, off the cables and inside the walls (`hall-objects.test.ts`). It lies in disorder (heaps and strays, no stacks or pallets, as the artists asked), settled offline by `bun scripts/bake-gold-piles.ts`, bars nobody can see left out, and drawn with the 44-triangle `lightLingotGeometry`.
- Loading: files the scene fetches live in `src/assets` and are imported in `scene-assets.ts`, so they get hashed, permanently cached addresses; `public/models` holds the artists' originals, which the site never loads. The site's robot is `kuka-kr16-r2010.light.glb`, made by `scripts/optimize-robot.mjs`; rerun it when the original changes. The page itself is tiny: the 3D code (`GrowthScene`) and the physics engine are separate chunks fetched in parallel, behind `Curtain`, which lifts when robot and hall lighting are ready.
- Draw calls: scenery built from many small meshes goes inside `Still`, and the robot's parts are merged per axis (`mergeStatic`); anything inside must not move or change. Compute noise textures with `field`, never per pixel.
- Overlay text is gold (`--gold`) on dark; the description card carries the artists' own text verbatim.
- Rank removals by support margins and probe Rapier snapshots before extraction; preserve the visible world's poses. Jitter the ranking, the push side and the pick among stable probes with `sim.random` so choices feel human, not optimal.
- Removal choice is a generator (`planRemoval`, physics `probe`) advanced within `sim.planBudget` ms per frame; never run route checks or probes as one blocking call in the live scene.
- Metal stack physics: stiff contacts (natural frequency 800 Hz, 32 iterations) so the tower neither sags nor sways; damping only for tower bars that are nearly still, near zero for anything falling. Matte cement floor in one piece: friction 0.5, restitution 0.06 (max-combined). A bar weighs 12 kg (`BAR_MASS`, the artists' figure; solid gold of its size would be 6.2 kg). Loose bars use their real tapered shape; tower bars a full cuboid. Substeps drop to 1/240 s while any bar moves fast and 1/480 s near impact speed, and loose bars predict contacts 3 cm ahead (not tower bars: it unsettles the stack), so impacts barely enter the slab. Released bars get a nose-down tumble and a little of the pull. A standing tower's bottom layer is fixed to the slab (a dynamic stack on a static floor sags ~0.1 mm per story into it whatever the solver settings); it is freed when worked on or when the tower falls. Fall checks accept bars flat either way up.
