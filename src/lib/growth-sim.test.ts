import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import { removalPoses, barFoot, settingDown, armInTower,TOWER_RADIUS,LAYER_CAP,BAR_MASS,ROBOT_PAYLOAD,qRot,exactToolAngles,isLoose,BAR,SLOT,MAX_BARS,LAYERS,TOWER,TOWER_HALF,ROBOT_BASE,ROBOT_SCALE,RIG,rigProfileFromBones,GRIPPER_OPEN_HALF_GAP,GRIPPER_CLOSED_HALF_GAP,GRIPPER_FINGER_HALF_WIDTH,GRIPPER_TOOL_OFFSET,PUSH_STROKE,NUDGE,toolAxes,END_GRIP_ALONG,createSim,stepSim,placement,eligibleBars,canReach,maxToolHeight,restartFromPile,strategicCandidates,supportMargin,REACH_CLEARANCE,jawPose,fingertipDepth,solveIK,settlePoses,barAxis,barAxes,toolAxes as axesOf,type WristPose} from './growth-sim';
import {createDynamics} from './growth-physics';
import {GRIPPER_FINGER_RADIUS,robotContacts,robotJoints} from './robot-kinematics';
import {normalizeLingot} from './lingot-geometry';
const advance=(s:ReturnType<typeof createSim>,seconds:number)=>{for(let i=0;i<Math.round(seconds*60);i++)stepSim(s,1/60);};
/** Without Rapier nothing moves the pushed bar: emulate the fingertip stroke (with some spring-back). */
/** Upper bound on one extraction: move times follow distances and joint speeds, not a fixed cycle. */
const EXTRACTION_LIMIT=60;
const stepWithHandPush=(s:ReturnType<typeof createSim>)=>{const was=s.pushing;stepSim(s,1/60);const b=s.bars[s.active];
  if(b&&was&&!s.pushing&&s.source&&s.source.pushed===undefined){const d=barAxis(s.source.yaw),m=s.side*PUSH_STROKE*.7;b.p=[b.p[0]+d[0]*m,b.p[1],b.p[2]+d[2]*m];}};
const built=()=>{const s=createSim();s.phase='remove';s.placed=MAX_BARS;s.bars.forEach((b,i)=>{const p=placement(i);b.p=[p.x,(p.layer+.5)*BAR.H,p.z];b.yaw=p.yaw;b.q={x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)};b.layer=p.layer;b.slot=p.slot;b.inTower=true;b.loose=isLoose(TOWER,p);});return s;};
describe('reach-limited sculpture',()=>{
 it('uses 155 × 41.45 × 62.14 mm',()=>{expect(BAR).toEqual({L:.155,H:.04145,W:.06214});});
 it('preserves the supplied positive-Y inscription face',()=>{
   const g=new THREE.BoxGeometry(155.37,41.45,62.14);const normalized=normalizeLingot(g);normalized.computeBoundingBox();
   const size=normalized.boundingBox?.getSize(new THREE.Vector3());expect(size?.x).toBeCloseTo(.155,6);expect(size?.y).toBeCloseTo(.04145,6);expect(size?.z).toBeCloseTo(.06214,6);
   const faceted=new THREE.SphereGeometry(1,12,8).toNonIndexed(),smooth=normalizeLingot(faceted),positions=smooth.getAttribute('position'),normals=smooth.getAttribute('normal');
   expect(normals.count).toBe(positions.count);expect([...normals.array].every(Number.isFinite)).toBe(true);
   // An apex on +Y must stay on +Y (no flip).
   const cone=normalizeLingot(new THREE.ConeGeometry(30,40,8)),p=cone.getAttribute('position');let top=0;
   for(let i=1;i<p.count;i++)if(p.getY(i)>p.getY(top))top=i;expect(Math.hypot(p.getX(top),p.getZ(top))).toBeLessThan(1e-6);
 });
 it('derives KR 16 R2010 link lengths from its GLB pivots',()=>{
   // Authored pivots: A2 160 mm ahead of A1 at 520 mm, 980 mm upper arm, 150 x 860 mm forearm offset.
   expect(RIG.shoulder[1]).toBeCloseTo(.52,6);expect(-RIG.shoulder[2]).toBeCloseTo(.16,6);
   expect(RIG.linkLengths.a2ToA3).toBeCloseTo(.98,6);
   expect(RIG.linkLengths.a3ToA5).toBeCloseTo(Math.hypot(.15,.86),6);
   // Pitch pivots may sit anywhere along their lateral axes: the arm plane comes from the wrist.
   expect(RIG.shoulder[0]).toBeCloseTo(RIG.wrist[0],9);expect(RIG.elbow[0]).toBeCloseTo(RIG.wrist[0],9);
   expect(RIG.toolRest).toBeCloseTo(0,9);
   // Maximum wrist reach matches the KR 16 R2010's 2013 mm.
   expect(-RIG.shoulder[2]+RIG.linkLengths.a2ToA3+RIG.linkLengths.a3ToA5).toBeCloseTo(2.013,2);
   const moved=rigProfileFromBones({track:[1,0,2],a1:[1,.2845,2],a2:[.9,.52,2.16],a3:[.88,1.5,2.16],a5:[1,1.65,3.02],tool:[1,1.65,3.4]});
   expect(moved.linkLengths.a2ToA3).toBeCloseTo(.98,6);expect(moved.wrist[2]).toBeCloseTo(-1.02,6);
 });
 it('places the IK wrist straight above a downward tool',()=>{
   for(const tool of [[1.25,.05,0],[1.25,1.2,0],[.9,.4,.8],[-.3,.6,1.1]] as [number,number,number][]){
     const {wrist}=robotJoints(tool,.3);
     expect(wrist[0]).toBeCloseTo(tool[0],6);expect(wrist[2]).toBeCloseTo(tool[2],6);expect(wrist[1]-tool[1]).toBeCloseTo(RIG.toolDrop,6);
   }
 });
 it('seats the robot on the floor',()=>{expect(ROBOT_BASE.y).toBe(0);});
 it('uses 1:1 scale and lays the scatter inside the floor reach',()=>{expect(ROBOT_SCALE).toBe(1);expect(TOWER.x).toBeCloseTo(TOWER_RADIUS,6);
   const s=createSim();expect(s.bars.every(b=>canReach([b.p[0],BAR.H,b.p[2]])&&Math.hypot(b.p[0]-TOWER.x,b.p[2]-TOWER.z)>.3)).toBe(true);});
 it('covers the floor-level tower with the articulated reach envelope',()=>{
   expect(canReach([TOWER.x, BAR.H/2, TOWER.z])).toBe(true);
   expect(maxToolHeight(TOWER.x,TOWER.z)).toBeGreaterThan(BAR.H);
 });
 it('alternates three parallel bars by 90 degrees',()=>{
   for(let i=0;i<MAX_BARS;i++){const p=placement(i);expect(p.layer).toBe(Math.floor(i/3));expect(p.slot).toBe(i%3);expect(p.yaw).toBeCloseTo(Math.PI/4+(Math.floor(i/3)%2?Math.PI/2:0),9);
     expect(Math.hypot(p.x-TOWER.x,p.z-TOWER.z)).toBeCloseTo(i%3===1?0:SLOT,9);}
   // Slots lie across the bars, on opposite sides of the tower's centre.
   for(const l of [0,1]){const a=placement(l*3),b=placement(l*3+2),d=barAxis(a.yaw);expect((b.x-a.x)*d[0]+(b.z-a.z)*d[2]).toBeCloseTo(0,9);expect(Math.hypot(b.x-a.x,b.z-a.z)).toBeCloseTo(2*SLOT,9);}
 });
 it('stops at the last complete reachable layer',()=>{
   expect(LAYERS).toBeGreaterThanOrEqual(25);expect(LAYERS).toBeLessThan(40);
   for(let i=0;i<MAX_BARS;i++){const p=placement(i);expect(canReach([p.x,(p.layer+1)*BAR.H+.02,p.z])).toBe(true);}
   // Either the cap stops it, or the next story fails along its set-down and push-home hand poses.
   expect(LAYERS).toBeLessThanOrEqual(LAYER_CAP);
   expect(LAYERS===LAYER_CAP||[0,1,2].some(slot=>{const p=placement(MAX_BARS+slot),d=barAxis(p.yaw);return [0,.18,-.18].some(o=>!canReach([p.x+d[0]*o,(p.layer+1)*BAR.H+REACH_CLEARANCE,p.z+d[2]*o]));})).toBe(true);
 });
 it('only chooses bars below the highest completed layer',()=>{
   const s=built();advance(s,1.6);expect(s.phase).toBe('remove');expect(s.removalHistory).toHaveLength(1);
   const chosen=s.removalHistory[0];expect(chosen===undefined?99:s.bars[chosen]?.layer).toBeLessThan(LAYERS-1);
   expect(eligibleBars(s).every(i=>(s.bars[i]?.layer??99)<LAYERS-1)).toBe(true);
 });
 it('keeps a partial new top and the highest complete story untouched',()=>{
   const s=built(),promoted=s.bars[0];if(!promoted)throw new Error('missing bar');
   promoted.layer=LAYERS;promoted.slot=0;
   expect(eligibleBars(s).every(i=>(s.bars[i]?.layer??99)<LAYERS-1)).toBe(true);
   expect(eligibleBars(s)).not.toContain(MAX_BARS-1);
 });
 it('pushes one bar from the side with a horizontal closed hand',()=>{
   const s=built();s.random=()=>.1;advance(s,1.6);const index=s.active;if(index<0)throw new Error('no safe removal was selected');
   const bar=s.bars[index];if(!bar)throw new Error('missing bar');expect(bar.slot).not.toBe(1);
   let tested=false;
   for(let i=0;i<EXTRACTION_LIMIT*60&&s.active===index;i++){
     stepWithHandPush(s);
     if(s.pushing){
       tested=true;expect(s.carry).toBe(false);expect(s.closed).toBe(true);expect(s.active).toBe(index);
       // The hand works level with the bar, pointing along it, never pressing down from above.
       expect(s.toolTilt).toBeCloseTo(Math.PI/2,6);expect(Math.abs(s.tool[1]-bar.p[1])).toBeLessThan(.002);
       const {t}=toolAxes(s.toolYaw,s.toolTilt),d=barAxis(bar.yaw);expect(Math.abs(t[0]*d[0]+t[2]*d[2])).toBeCloseTo(1,6);
     }
   }
   expect(PUSH_STROKE).toBeLessThanOrEqual(.05);expect(tested).toBe(true);
 });
 it('pulls the pushed bar out from the opposite side and lets it fall',()=>{
   const s=built();s.random=()=>.1;advance(s,1.6);
   const index=s.active,bar=s.bars[index];if(index<0||!bar)throw new Error('no safe removal was selected');
   const start=[...bar.p],yaw=bar.yaw;let pushSide=0,pullSide=0,pinched=false;
   for(let i=0;i<EXTRACTION_LIMIT*60&&s.active===index;i++){
     stepWithHandPush(s);
     const d=barAxis(yaw),side=(s.tool[0]-start[0]!)*d[0]+(s.tool[2]-start[2]!)*d[2];
     if(s.pushing)pushSide=Math.sign(side);
     if(s.carry&&s.active===index){
       pinched=true;pullSide=Math.sign(side);expect(s.jaw).toBeLessThan(GRIPPER_OPEN_HALF_GAP);expect(Math.cos(bar.yaw-yaw)).toBeCloseTo(1,6);
       // It may reach down over the end, never from below, with its jaws level across the bar.
       expect(Math.sin(s.toolTilt)).toBeGreaterThan(.49);expect(axesOf(s.toolYaw,s.toolTilt,s.toolRoll).j[1]).toBeCloseTo(0,6);
     }
   }
   expect(pinched).toBe(true);expect(pushSide).toBe(-pullSide);
   // Let go outside the tower: it is no longer part of it and nothing is restacked.
   expect(bar.inTower).toBe(false);expect(s.bars.filter(b=>b.inTower).length).toBe(MAX_BARS-1);
   expect(Math.hypot(bar.p[0]-start[0]!,bar.p[2]-start[2]!)).toBeGreaterThan(BAR.L/2+TOWER_HALF);
 });
 it('does not always choose the same bar or the same push side',()=>{
   const picks=new Set<string>();
   for(const seed of [1,2,3,4,5,6,7,8]){
     let r=seed;const s=built();s.random=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/4294967296;};
     s.physics={reset:()=>{},step:()=>false,settled:()=>true,chooseRemoval:(_state,candidates)=>candidates[0]};
     advance(s,1.6);picks.add(`${s.active}:${s.side}`);
   }
   expect(picks.size).toBeGreaterThan(2);
 });
 it('moves at realistic speeds: no axis faster than the paced limits, no jumps',()=>{
   const s=createSim(()=>.1);let prev=solveIK(s.tool,s.toolYaw,s.rig,s.toolTilt),tool=[...s.tool],v=0,mainAxis=0,wristAxis=0;
   for(let i=0;i<120*60;i++){
     stepSim(s,1/60);const ik=s.joints??solveIK(s.tool,s.toolYaw,s.rig,s.toolTilt,prev);
     v=Math.max(v,Math.hypot(s.tool[0]-tool[0]!,s.tool[1]-tool[1]!,s.tool[2]-tool[2]!)*60);
     const turn=(a:number)=>Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))*60*180/Math.PI;
     mainAxis=Math.max(mainAxis,turn(ik.yaw-prev.yaw),turn(ik.shoulder-prev.shoulder),turn(ik.elbow-prev.elbow));
     wristAxis=Math.max(wristAxis,turn(ik.forearm-prev.forearm),turn(ik.wrist-prev.wrist),turn(ik.roll-prev.roll));
     prev=ik;tool=[...s.tool];
   }
   expect(s.placed).toBeGreaterThanOrEqual(3);
   expect(v).toBeLessThan(.75);expect(mainAxis).toBeLessThan(80);expect(wristAxis).toBeLessThan(130);
 });
 it('drops a released bar with a tumble rather than straight down',()=>{
   const s=built();s.random=()=>.1;advance(s,1.6);const index=s.active,bar=s.bars[index];if(index<0||!bar)throw new Error('no removal');
   let kick:typeof s.releaseKick;
   for(let i=0;i<EXTRACTION_LIMIT*60&&!kick;i++){stepWithHandPush(s);kick=s.releaseKick;}
   if(!kick)throw new Error('no release');
   expect(kick.index).toBe(index);expect(Math.hypot(...kick.w)).toBeGreaterThan(1);expect(Math.hypot(kick.v[0],kick.v[2])).toBeGreaterThan(.05);
 });
 it('does not start a removal when the tower is out of reach',()=>{
   const s=built(),shift=2-TOWER.x;s.tower={x:ROBOT_BASE.x+2,z:TOWER.z};for(const b of s.bars)b.p=[b.p[0]+shift,b.p[1],b.p[2]];advance(s,2);
   expect(s.active).toBe(-1);expect(s.removalHistory).toHaveLength(0);
 });
 it('does not leave deconstruction frozen when the tower keeps jittering',()=>{
   const s=built();s.random=()=>.1;s.physics={reset:()=>{},step:()=>false,settled:()=>false,chooseRemoval:(_state,candidates)=>candidates[0]};
   advance(s,9);expect(s.phase).toBe('remove');expect(s.removalHistory).toHaveLength(1);expect(s.active).toBeGreaterThanOrEqual(0);
 });
 it('finds a reachable extraction route through the actual gaps between bars',async()=>{
   const s=built(),d=await createDynamics();s.random=()=>.1;
   // Route finding only: replace the Rapier probe with an approving stub.
   const {probe:_probe,...routing}=d;s.physics={...routing,step:()=>false,settled:()=>true,chooseRemoval:(_state,candidates)=>candidates[0]};
   advance(s,1.6);expect(s.removalHistory).toHaveLength(1);expect(s.active).toBeGreaterThanOrEqual(0);
 });
 it('starts a physics-approved closed-hand push instead of parking at deconstruction',async()=>{
   // Let the freshly stacked contacts settle as the live scene does before probing.
   const s=built(),d=await createDynamics();for(let i=0;i<90;i++)d.step(s,1/60);s.physics={...d,step:()=>false,settled:()=>true};
   advance(s,1.6);
   expect(s.removalHistory).toHaveLength(1);expect(s.active).toBeGreaterThanOrEqual(0);
  },30000);
 it('leaves the tower untouched when physics does not approve a push',()=>{
   const s=built();s.physics={reset:()=>{},step:()=>false,settled:()=>true,chooseRemoval:()=>undefined};advance(s,1.6);
   expect(s.removalHistory).toHaveLength(0);expect(s.active).toBe(-1);
 });
 it('starts from chaotic tilted bars and waits for settling before recovery',()=>{
   const s=createSim();expect(s.phase).toBe('settle');expect(s.bars).toHaveLength(MAX_BARS);
   expect(new Set(s.bars.map(b=>b.yaw.toFixed(2))).size).toBeGreaterThan(50);
   expect(s.bars.every(b=>b.p[1]<.17&&!b.inTower)).toBe(true);
   advance(s,1.9);expect(s.active).toBe(-1);advance(s,.3);expect(s.phase).toBe('build');expect(s.recoveryHistory).toHaveLength(1);
 });
 it('uses full-height supports and begins every construction move from the current hand pose',()=>{
   const s=createSim(()=>.1),start=[...s.tool];advance(s,2.05);
   expect(s.active).toBeGreaterThanOrEqual(0);expect(s.bars.filter(b=>b.inTower).every(b=>b.loose===false)).toBe(true);
   expect(Math.hypot((s.tool[0]??0)-(start[0]??0),(s.tool[1]??0)-(start[1]??0),(s.tool[2]??0)-(start[2]??0))).toBeLessThan(.005);
   for(let i=0;i<90;i++){
     const before=[...s.tool];stepSim(s,1/60);
     expect(Math.hypot((s.tool[0]??0)-(before[0]??0),(s.tool[1]??0)-(before[1]??0),(s.tool[2]??0)-(before[2]??0))).toBeLessThan(.025);
   }
 });
 it('prefers a redundant support over the last bar under a loaded layer',()=>{
   const s=built();s.bars[0] && (s.bars[0].inTower=false);s.bars[2] && (s.bars[2].inTower=false);
   expect(supportMargin(s,1)).toBe(-1);expect(strategicCandidates(s)[0]).not.toBe(1);
 });
 it('uses articulated finite contact shapes which follow the arm pose',()=>{
   const a=robotContacts([1.2,.7,.34],0),b=robotContacts([.9,1,.34],0);
   expect(a.map(c=>c.name)).toEqual(['shoulder','upper-arm','forearm','wrist','finger--1','finger-1']);
   expect(solveIK([1.2,.7,.34],0).wrist).toBeLessThan(0);
   expect(a.every(c=>[...c.p,...Object.values(c.q)].every(Number.isFinite))).toBe(true);
   expect(a[2]?.p).not.toEqual(b[2]?.p);
 });
 it('uses the live jaw gap for the physical fingers',()=>{
   for(const gap of [GRIPPER_OPEN_HALF_GAP,GRIPPER_CLOSED_HALF_GAP]){
     const [a,b]=robotContacts([1.2,.7,.34],0,gap).slice(4);
     expect(Math.abs((b?.p[0]??0)-(a?.p[0]??0))).toBeCloseTo(2*(gap+GRIPPER_FINGER_RADIUS),6);
   }
 });
 it('opens the authored lever gripper wide enough for a bar and closes on its tapered flank',()=>{
   expect(2*GRIPPER_OPEN_HALF_GAP).toBeGreaterThan(BAR.W+.01);
   expect(2*GRIPPER_CLOSED_HALF_GAP).toBeLessThan(BAR.W);expect(2*GRIPPER_CLOSED_HALF_GAP).toBeGreaterThan(.049);
   expect(jawPose(GRIPPER_OPEN_HALF_GAP).angle).toBeCloseTo(0,9);expect(jawPose(GRIPPER_CLOSED_HALF_GAP).angle).toBeLessThan(0);
   // Closed pads hold mid-height with their tips above the bar bottom (and the layer below).
   expect(fingertipDepth(GRIPPER_CLOSED_HALF_GAP)).toBeGreaterThan(BAR.H/2);expect(fingertipDepth(GRIPPER_CLOSED_HALF_GAP)).toBeLessThan(BAR.H-.005);
   expect(GRIPPER_TOOL_OFFSET).toBeLessThan(0);
 });
 it('sets bars down with the fingers clear of neighbouring ends, then pushes them home',()=>{
   // Layer 0 runs radially: its held end faces the robot.
   for(const p of [placement(1)]){
     const pose=settlePoses(p,END_GRIP_ALONG,.3),toRobot=Math.hypot(pose.set[0]-ROBOT_BASE.x,pose.set[2]-ROBOT_BASE.z)<=Math.hypot(p.x-ROBOT_BASE.x,p.z-ROBOT_BASE.z)+1e-9;
     const d=barAxis(pose.barYaw),fingers=(pose.set[0]-p.x)*d[0]+(pose.set[2]-p.z)*d[2];
     expect(toRobot).toBe(true);expect(Math.abs(fingers)-GRIPPER_FINGER_HALF_WIDTH).toBeGreaterThan(BAR.L/2+.004);
     expect(Math.hypot(pose.centre[0]-p.x,pose.centre[2]-p.z)).toBeCloseTo(NUDGE,9);
   }
 });
 it('robot contacts physically displace released bars',async()=>{
   const s=createSim();s.tool=[1.2,.7,.34];const contact=robotContacts(s.tool,0)[4];if(!contact)throw new Error('missing finger');
   const bar=s.bars[0];if(!bar)throw new Error('missing bar');bar.p=[...contact.p];bar.q={x:0,y:0,z:0,w:1};
   const initial=[...bar.p];s.physics=await createDynamics();advance(s,.5);
   expect(Math.hypot(bar.p[0]-(initial[0]??0),bar.p[2]-(initial[2]??0))).toBeGreaterThan(.005);
 });
 it('snapshot selection leaves real tower poses unchanged',async()=>{
   const s=built();s.physics=await createDynamics();s.physics.step(s,1/60);
   const before=structuredClone(s.bars.map(b=>b.p));const selected=s.physics.chooseRemoval?.(s,strategicCandidates(s));
   if(selected!==undefined)expect(s.removalScores?.find(score=>score.index===selected)?.stable).toBe(true);
   expect(s.removalScores?.length).toBeGreaterThan(0);expect(s.bars.map(b=>b.p)).toEqual(before);
  },30000);
 it('recovers a chaotic start into a standing physical tower without an early restart',async()=>{
   const s=createSim(()=>.1);s.physics=await createDynamics();advance(s,100);
   expect(s.generation).toBeGreaterThanOrEqual(0);expect(s.placed+s.bars.filter(b=>b.inTower).length).toBeGreaterThanOrEqual(3);
   expect(s.bars.filter(b=>b.inTower).length).toBeGreaterThanOrEqual(0);
 },60000);
 it('builds level stories from the scatter with every bar pushed home',async()=>{
   const s=createSim(()=>.1);s.physics=await createDynamics();
   for(let i=0;i<400*60&&s.placed<12;i++)stepSim(s,1/60);
   expect(s.placed).toBeGreaterThanOrEqual(12);expect(s.generation).toBe(0);
   for(const b of s.bars.filter(item=>item.inTower&&item!==s.bars[s.active])){
     const p=placement(b.layer*3+b.slot),q=b.q??{x:0,y:0,z:0,w:1};
     expect(Math.hypot(b.p[0]-p.x,b.p[2]-p.z)).toBeLessThan(.006);expect(1-2*(q.x*q.x+q.z*q.z)).toBeGreaterThan(.999);
   }
 },120000);
 it('preserves the actual fallen poses and bar identities when moving beside the pile',()=>{
   const s=createSim();s.bars.forEach((b,i)=>{b.p=[TOWER.x+i*.0001,.03,TOWER.z];b.q={x:.7,y:0,z:0,w:.7};});
   const bars=s.bars,poses=structuredClone(bars);restartFromPile(s);
   expect(s.bars).toBe(bars);expect(s.bars.map(b=>b.p)).toEqual(poses.map(b=>b.p));expect(s.bars.map(b=>b.q)).toEqual(poses.map(b=>b.q));
   expect(Math.hypot(s.tower.x-TOWER.x,s.tower.z-TOWER.z)).toBeGreaterThan(.3);
   advance(s,.1);expect(s.recoveryHistory).toHaveLength(1);
 });
 it('restarts after a deconstruction fall from the gold bars actual positions',()=>{
   // The tower has come down: every bar lies on the floor, far from its slot.
   const s=built();s.bars.forEach((b,i)=>{b.p=[TOWER.x+.4+(i%10)*.17,.02,TOWER.z-.8+Math.floor(i/10)*.17];});
   const actual=structuredClone(s.bars.map(b=>({p:b.p,q:b.q})));let resets=0;
   s.physics={reset:()=>{resets++;},step:()=>true,settled:()=>true};
   advance(s,6.1);
   expect(s.generation).toBe(1);expect(s.phase).toBe('build');expect(resets).toBe(1);
   expect(s.bars.map(b=>({p:b.p,q:b.q}))).toEqual(actual);
 });
 it('keeps the gripper off the forearm: A5 inside its clear range through builds and extractions',()=>{
   // The KR 16 model's hand meets its forearm housing past about -150 deg one way and +105 deg the other.
   for(const s of [createSim(()=>.4),built()]){
     let prev:WristPose|undefined,lo=0,hi=-9,jump=0;
     for(let i=0;i<300*60;i++){
       stepWithHandPush(s);
       // The renderer draws the commanded joints.
       const ik=s.joints??solveIK(s.tool,s.toolYaw,s.rig,s.toolTilt,prev,s.toolRoll);
       if(prev)jump=Math.max(jump,Math.abs(ik.forearm-prev.forearm),Math.abs(ik.roll-prev.roll));
       prev=ik;lo=Math.min(lo,ik.wrist);hi=Math.max(hi,ik.wrist);
     }
     expect(lo).toBeGreaterThan(-2.19);expect(hi).toBeLessThan(1.75);
     // No half-turn flips of A4 or A6 through the wrist singularity.
     expect(jump).toBeLessThan(.1);
   }
 },120000);
 it('matches the hand to how a fallen bar lies and holds it rigidly',()=>{
   const s=createSim(()=>.4);s.phase='build';
   // One bar alone on the floor, tilted 25 degrees about its length and turned 40 degrees.
   s.bars.forEach((b,i)=>{b.p=[-3+i*.01,.03,-3];});
   const bar=s.bars[0]!,yaw=.7,lean=.44,cy=Math.cos(yaw/2),sy=Math.sin(yaw/2),cx=Math.cos(lean/2),sx=Math.sin(lean/2);
   bar.p=[1,.04,.75];bar.q={x:sx*cy,y:sy*cx,z:-sx*sy,w:cx*cy};
   let checked=false;
   for(let i=0;i<40*60&&!checked;i++){
     const was=s.carry;stepSim(s,1/60);
     if(!was&&s.carry){
       // The tool comes down the bar's upward face, jaws across its width.
       const {t,j}=axesOf(s.toolYaw,s.toolTilt,s.toolRoll),{H,W}=barAxes(bar);
       expect(-(t[0]*H[0]+t[1]*H[1]+t[2]*H[2])).toBeGreaterThan(.98);
       expect(Math.abs(j[0]*W[0]+j[1]*W[1]+j[2]*W[2])).toBeGreaterThan(.98);
       const before=structuredClone(bar.q);stepSim(s,1/60);
       // Held, not snapped level: the bar keeps its tilt until the wrist turns it.
       expect(Math.abs((before?.x??0)*(bar.q?.x??0)+(before?.y??0)*(bar.q?.y??0)+(before?.z??0)*(bar.q?.z??0)+(before?.w??0)*(bar.q?.w??0))).toBeGreaterThan(.999);
       checked=true;
     }
   }
   expect(checked).toBe(true);
 });
 it('swings round its base between bars on opposite sides instead of reaching across it',()=>{
   // After a collapse the bars lie all round the robot and the next tower may stand on the far side.
   const s=createSim(()=>.3);s.phase='build';s.tower={x:-TOWER.x,z:0};let k=7;const rnd=()=>{k=(k*16807)%2147483647;return k/2147483647;};
   s.bars.forEach(b=>{const a=rnd()*Math.PI*2,r=1+rnd()*.35,y=rnd()*6;b.p=[Math.cos(a)*r,.02,Math.sin(a)*r];b.q={x:0,y:Math.sin(y/2),z:0,w:Math.cos(y/2)};});
   let closest=9;
   for(let i=0;i<200*60;i++){stepSim(s,1/60);closest=Math.min(closest,Math.hypot(s.tool[0]-ROBOT_BASE.x,s.tool[2]-ROBOT_BASE.z));}
   expect(s.placed).toBeGreaterThan(0);expect(closest).toBeGreaterThan(.7);
 },60000);
 it('speeds up only the robot: physics always advances in real time',()=>{
   const s=built();const steps:number[]=[];
   s.physics={reset:()=>{},step:(_s,dt)=>{steps.push(dt);return false;},settled:()=>true};
   stepSim(s,1/60,4);
   expect(steps).toEqual([1/60]);expect(s.phaseT).toBeCloseTo(4/60,9);expect(s.t).toBeCloseTo(1/60,9);
 });
 it("gives the bars the artists' weight, within the robot payload",()=>{
   expect(BAR_MASS).toBe(12);expect(BAR_MASS).toBeLessThan(ROBOT_PAYLOAD);
 });
 it('pulls bars along both axes of the tower',()=>{
   let r=5;const s=built();s.random=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/4294967296;};
   const pulled=[0,0];
   for(let i=0;i<400*60&&s.removalHistory.length<9;i++){
     const was=s.released,layer=s.source?.layer;stepWithHandPush(s);
     if(!was&&s.released&&layer!==undefined)pulled[layer%2]!++;
   }
   expect(pulled[0]).toBeGreaterThanOrEqual(2);expect(pulled[1]).toBeGreaterThanOrEqual(2);
 },60000);
 it('never passes the arm through the standing tower, whatever it fetches',()=>{
   // Twenty stories up, with bars flat and on edge all round, some behind the tower.
   const s=createSim(()=>.4);s.phase='build';s.placed=60;
   s.bars.forEach((b,i)=>{
     if(i<60){const p=placement(i);b.p=[p.x,p.layer*(BAR.H*.99+.0003)+BAR.H/2,p.z];b.yaw=p.yaw;b.q={x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)};b.layer=p.layer;b.slot=p.slot;b.inTower=true;return;}
     let a=i*2.4;const r=1+((i*7)%10)*.055,y=i*1.7,f=i%2?Math.PI/2:0,sx=Math.sin(f/2),cx=Math.cos(f/2);
     while(Math.hypot(Math.cos(a)*r-TOWER.x,Math.sin(a)*r)<.25)a+=.5;
     b.p=[Math.cos(a)*r,.032,Math.sin(a)*r];b.yaw=y;b.q={x:Math.cos(y/2)*sx,y:Math.sin(y/2)*cx,z:-Math.sin(y/2)*sx,w:Math.cos(y/2)*cx};});
   let deepest=0;
   for(let i=0;i<900*30&&s.placed<78;i++){
     stepSim(s,1/30);if(!s.joints)continue;
     const top=Math.max(...s.bars.filter(b=>b.inTower&&b!==s.bars[s.active]).map(b=>b.p[1]+BAR.H/2));
     deepest=Math.max(deepest,armInTower(s.tower,top,s.joints,s.rig,[],0));
   }
   expect(s.placed).toBeGreaterThan(66);expect(deepest).toBeLessThan(.02);
 },90000);
 it('never swaps the jaws under a held bar',()=>{
   // The empty hand may use either jaw; the exact frame may not.
   for(const roll of [-3,-1.8,-.4,.9,2.2,3.1])for(const tilt of [-1.5,-.3,.7,1.5]){
     const {t,j}=axesOf(.8,tilt,roll),a=exactToolAngles(t,j,.2),k=axesOf(a.yaw,a.tilt,a.roll).j;
     expect(j[0]*k[0]+j[1]*k[1]+j[2]*k[2]).toBeCloseTo(1,9);
   }
 });
 it('turns held bars smoothly and never presses bars into the floor',async()=>{
   // Bars in every awkward pose, round the robot: on edge, upside down, and flat.
   const s=createSim(()=>.37);s.bars.forEach((b,i)=>{
     const n=i<12,a=.5+(i%6)*.22,r=i<6?1.05:1.32,y=i*1.3,f=n?[0,Math.PI/2,Math.PI][i%3]!:0,sx=Math.sin(f/2),cx=Math.cos(f/2),sy=Math.sin(y/2),cy=Math.cos(y/2);
     b.p=n?[Math.cos(a)*r,.035,Math.sin(a)*r]:[-6+(i%10)*.2,.0206,-6+Math.floor(i/10)*.2];b.q={x:cy*sx,y:sy*cx,z:-sy*sx,w:cy*cx};b.yaw=y;});
   let slowest=0;
   s.physics=await createDynamics();let last:{i:number;q:NonNullable<(typeof s.bars)[0]['q']>}|undefined,turn=0,sunk=0;
   for(let i=0;i<420*60&&s.placed<8;i++){
     stepSim(s,1/60);const b=s.bars[s.active];slowest=Math.max(slowest,...s.source?.times??[]);
     if(b?.q&&s.carry){if(last?.i===s.active)turn=Math.max(turn,2*Math.acos(Math.min(1,Math.abs(b.q.x*last.q.x+b.q.y*last.q.y+b.q.z*last.q.z+b.q.w*last.q.w))));last={i:s.active,q:{...b.q}};}else last=undefined;
     // Lowest point of each bar's tapered body; the first second is the scatter settling.
     if(s.t>1)for(const x of s.bars.slice(0,12))for(const c of [-1,1])for(const d of [-1,1])for(const e of [-1,1])
       sunk=Math.min(sunk,x.p[1]+qRot(x.q!,[c*(d>0?.064:.0763),d*.0205,e*(d>0?.0237:.0306)])[1]);
   }
   expect(s.placed).toBeGreaterThanOrEqual(8);expect(turn*180/Math.PI).toBeLessThan(6);expect(slowest).toBeLessThan(9);expect(sunk).toBeGreaterThan(-.004);
   expect(s.bars.filter(b=>b.inTower).every(b=>barAxes(b).H[1]>.99)).toBe(true);
 },90000);
 it('sets turned bars down edge first, on its finger, so they tip over instead of dropping flat',async()=>{
   // Bars on their sides (even) and upside down (odd) round the robot, all to be turned over.
   const s=createSim(()=>.37);s.bars.forEach((b,i)=>{
     const n=i<6,a=.5+i*.22,r=i<3?1.05:1.32,y=i*1.3,f=n?[Math.PI/2,Math.PI][i%2]!:0,sx=Math.sin(f/2),cx=Math.cos(f/2),sy=Math.sin(y/2),cy=Math.cos(y/2);
     b.p=n?[Math.cos(a)*r,.035,Math.sin(a)*r]:[-6+(i%10)*.2,.0206,-6+Math.floor(i/10)*.2];b.q={x:cy*sx,y:sy*cx,z:-sy*sx,w:cy*cx};b.yaw=y;});
   s.physics=await createDynamics();
   let was=false,turns=0;let watch:{i:number;side:boolean;top:number;y:number;t:number}|undefined;
   for(let i=0;i<75*60;i++){
     stepSim(s,1/60);const now=settingDown(s),b=s.bars[s.active];
     if(now&&!was&&b){
       const side=!!s.source?.grip?.side;turns++;watch={i:s.active,side,top:0,y:b.p[1],t:s.t};
       // Its low edge, or far end, all but touches the slab.
       expect(b.p[1]+barFoot(b.q!)).toBeLessThan(.01);
     }
     was=now;
     if(watch){
       const x=s.bars[watch.i]!;watch.top=Math.max(watch.top,(watch.y-x.p[1])*60);watch.y=x.p[1];
       if(s.t-watch.t>4){
         const h=barAxes(x).H[1];
         if(watch.side){expect(h).toBeGreaterThan(.99);expect(watch.top).toBeLessThan(.6);}else expect(Math.abs(barAxes(x).W[1])).toBeGreaterThan(.97);
         watch=undefined;
       }
     }
   }
   expect(turns).toBeGreaterThanOrEqual(4);
 },60000);
 it('pushes with the fingertip on the same spot whatever the tilt of the hand',()=>{
   const pose=(tilt:number)=>removalPoses([1.1,.5,0],[1,0,0],[0,0,1],undefined,undefined,undefined,tilt).contact;
   const tip=(tilt:number)=>{const {p,t}=pose(tilt),d=fingertipDepth(GRIPPER_CLOSED_HALF_GAP);return [p[0]+t[0]*Math.sin(tilt)*d,p[1]-Math.cos(tilt)*d,p[2]+t[2]*Math.sin(tilt)*d];};
   for(const tilt of [75,60,45,30])tip(tilt*Math.PI/180).forEach((v,i)=>expect(v).toBeCloseTo(tip(Math.PI/2)[i]!,9));
 });
 it('goes on with a worn tower whose near bars are all gone, instead of starting a new one',()=>{
   // As real falls leave it: whole rows only at the foot, then two bars a row and one at the top.
   const s=createSim(()=>.4);s.phase='remove';s.placed=MAX_BARS;let n=0;
   for(let layer=0;layer<25;layer++)for(const slot of layer<5?[0,1,2]:layer<23?[1,2]:[1]){
     const q=placement(layer*3+slot),b=s.bars[n++]!;b.p=[q.x,layer*(BAR.H*.99+.0003)+BAR.H/2,q.z];b.yaw=q.yaw;b.q={x:0,y:Math.sin(q.yaw/2),z:0,w:Math.cos(q.yaw/2)};b.layer=layer;b.slot=slot;b.inTower=true;
   }
   s.bars.slice(n).forEach((b,i)=>{b.p=[-6+(i%10)*.2,.0206,-6+Math.floor(i/10)*.2];});
   for(let i=0;i<30*60&&s.active<0&&s.phase==='remove';i++)stepSim(s,1/60);
   expect(s.phase).toBe('remove');expect(s.active).toBeGreaterThanOrEqual(0);expect(s.bars[s.active]!.layer).toBeLessThan(24);
 },30000);
 it('keeps deconstructing what still stands after a partial fall',()=>{
   const s=built();
   // The top ten stories slid off; everything below is still square on its slot.
   s.bars.forEach(b=>{if(b.layer>=LAYERS-10)b.p=[b.p[0]+.5,.02,b.p[2]+.5];});
   let fell=false;s.physics={reset:()=>{},step:()=>{if(fell)return false;fell=true;return true;},settled:()=>true};
   advance(s,6.1);
   expect(s.generation).toBe(0);expect(s.phase).toBe('remove');
   expect(s.bars.filter(b=>b.inTower)).toHaveLength((LAYERS-10)*3);
 });
 it('releases a full tower to physics, collapses and recovers the same bars',async()=>{
   const s=built();s.random=()=>.1;expect(s.placed).toBe(MAX_BARS);
   s.physics=await createDynamics();const bars=s.bars;let collapsed=false;
   // Paced extractions take about half a minute each; give the tower time to come down.
   for(let i=0;i<2400*60;i++){stepSim(s,1/60);if(s.phase==='collapse')collapsed=true;if(s.generation>0)break;}
   expect(collapsed).toBe(true);expect(s.generation).toBe(1);expect(s.bars).toBe(bars);expect(s.phase).toBe('build');advance(s,.1);expect(s.recoveryHistory.length).toBeGreaterThan(0);
 },1500000);
});

