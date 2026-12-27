import { cableDistance } from './supply-cables';
// Pure choreography. Metres, Y up; physics owns released bar poses.
export const BAR = { L: .155, W: .06214, H: .04145 };
/** Rapier contact cuboid, slightly inset so neighbours never start interpenetrating. */
export const BAR_CONTACT = { L: BAR.L * .985, H: BAR.H * .99, W: BAR.W * .985 };
// The lingot tapers (bottom ~154 x 61.5 mm, top ~125 x 49 mm). Slots are packed
// as tight as the bottoms allow so cross bars keep their centre over the next layer.
export const SLOT = .0635;
/** Half the tower footprint: outer cross bars reach SLOT + W/2 from the centre. */
export const TOWER_HALF = SLOT + BAR.W / 2;
export const ROBOT_SCALE = 1;
/** The KR 16 R2010 GLB faces +Z; the solver's rest forward is -Z. Renderer and IK share this yaw. */
export const ROBOT_MODEL_YAW = Math.PI;
export const ROBOT_BASE = { x: 0, y: 0, z: 0 };

// KR 16 R2010 lever gripper. Authored values are in the gripper's own frame;
// the hand is scaled so its rest opening (74 mm) clears a 62 mm bar.
export const GRIPPER_SCALE = 1.5;
const LEVER_T = .0216, LEVER_S = .0321; // lever pivot -> finger pivot (tool axis, jaw axis)
const LEVER_R = Math.hypot(LEVER_T, LEVER_S), LEVER_REST = Math.atan2(LEVER_S, LEVER_T);
/** Pad inner face to the jaw centre line, at the authored (fully open) pose. */
export const GRIPPER_OPEN_HALF_GAP = .0248 * GRIPPER_SCALE;
/** Pads close on the tapered bar flank at mid-height (~55.8 mm across). */
export const GRIPPER_CLOSED_HALF_GAP = .0279;
/** Pad thickness/2 across the jaw, and pad width/2 along the bar. */
export const GRIPPER_FINGER_RADIUS = .0065;
export const GRIPPER_FINGER_HALF_WIDTH = .0063 * GRIPPER_SCALE;
export const GRIPPER_JAW_SPEED = .08;
const PAD_HALF_LENGTH = .0064 * GRIPPER_SCALE;
/** A5 to the flange (152.9 mm), then the housing until the fingers emerge. */
export const WRIST_TO_FINGERS = .1529 + .0936 * GRIPPER_SCALE;
/** Parallel-lever jaw pose for a pad half-gap: lever angle and how far the pads advance along the tool axis. */
export function jawPose(halfGap:number):{angle:number;advance:number} {
  const ds=(halfGap-GRIPPER_OPEN_HALF_GAP)/GRIPPER_SCALE;
  const angle=Math.asin(Math.min(1,Math.max(-1,(LEVER_S+ds)/LEVER_R)))-LEVER_REST;
  return {angle,advance:(LEVER_R*Math.cos(LEVER_REST+angle)-LEVER_T)*GRIPPER_SCALE};
}
const CLOSED_ADVANCE = jawPose(GRIPPER_CLOSED_HALF_GAP).advance;
/** Tool point = closed pad centre backed off half a bar: with the tool on a bar's top face the pads hold its mid-height. */
export const GRIPPER_TOOL_OFFSET = CLOSED_ADVANCE - BAR.H / 2;
/** Pad tip depth below the tool point for a jaw half-gap. */
export function fingertipDepth(halfGap:number):number { return PAD_HALF_LENGTH + BAR.H / 2 + jawPose(halfGap).advance - CLOSED_ADVANCE; }
/** End grip: pad centre from the bar centre, leaving the pads clear of a neighbour's end once nudged out. */
export const END_GRIP_ALONG = BAR.L / 2 - .0155;
/** Bars are set down this far out along their length, beyond their neighbours' ends, then pushed home. */
export const NUDGE = .03;
/** Fingers stay this far outside a tower face. */
export const FINGER_CLEAR = GRIPPER_FINGER_HALF_WIDTH + .004;

// The tower stands turned 45 degrees to the arm's line of sight (`towerYaw`). Square on, bars
// pointing at the robot could never be worked: the hand cannot get behind the tower to pull
// them. Turned, every bar of either axis has a near end to push and a far end to pull.
export const TOWER_RADIUS = 1.1;
export const TOWER = { x: ROBOT_BASE.x + TOWER_RADIUS, z: ROBOT_BASE.z };
/** The starting scatter lies beside the tower, inside the KR 16 floor reach. */
export const PILE = { x: .95, z: .8 };
export const REST_TOOL:[number,number,number] = [.9, .95, .35];
const REMOVE_SETTLE_TIMEOUT = 8;
export type Vec = [number, number, number];
export type Quat = { x:number; y:number; z:number; w:number };
export type RigProfile = {
  yaw:Vec; shoulder:Vec; elbow:Vec; wrist:Vec; roll:Vec; toolDrop:number;
  /** Rest angle of A5 -> tool in the forward/up plane (0 = forward, pi/2 = up). */
  toolRest:number;
  linkLengths:{ a1ToA2:number; a2ToA3:number; a3ToA5:number; a5ToTool:number };
};
export type RigBonePositions = { track:Vec; a1:Vec; a2:Vec; a3:Vec; a5:Vec; tool:Vec };
/** Gold bars are solid metal rigid bodies: heavy, high metal-on-metal friction, a dull clink. */
/** The stamped top face of the tapered bar (the bottom is BAR.L x BAR.W). */
export const BAR_TOP = { L: .130, W: .0481 };
/** Mass of one bar, kg: the artists' figure (solid gold of this size would be 6.2 kg). */
export const BAR_MASS = 12;
/** Rated payload of the KR 16 R2010, kg: a bar and the gripper stay well inside it. */
export const ROBOT_PAYLOAD = 16;
export const BAR_RESTITUTION = .02;
/** Steel-trowelled concrete floor against gold: slightly less grip than metal on metal, a low bounce. */
export const CONCRETE_FRICTION = .5;
export const CONCRETE_RESTITUTION = .06;
export type Placement = { x:number; z:number; yaw:number; layer:number; slot:number };
export type Bar = { p:Vec; yaw:number; pitch:number; roll:number; visible:boolean; layer:number; slot:number; inTower:boolean; q?:Quat; loose?:boolean;
  /** Attempts to turn this bar over in the air. */
  rights?:number;
  /** No clear floor or hand pose to turn it over: it may be squared in the jaws as a last resort. */
  stuck?:boolean };
export type Dynamics = { reset:()=>void; step:(s:Sim,dt:number)=>boolean; settled:()=>boolean; chooseRemoval?:(s:Sim,candidates:number[],routes?:{index:number;side:number}[])=>number|undefined;
  /** Incremental push probe of one bar; each next() advances a few physics steps. */
  probe?:(s:Sim,index:number,side:number)=>Generator<void,{index:number;stable:boolean;motion:number}|undefined,void>; };
export type Sim = {
  t:number; phase:'settle'|'build'|'remove'|'collapse'|'rest'; phaseT:number;
  placed:number; bars:Bar[]; plan:Placement[]; carry:boolean; tool:Vec; toolYaw:number;
  /** 0: tool points straight down; pi/2: it points horizontally, across its jaw axis. */
  toolTilt:number;
  /** Jaw-axis turn about the tool axis (0: jaws horizontal), so the hand can match a tilted bar. */
  toolRoll:number;
  active:number; moves:number; removalHistory:number[]; rig:RigProfile;
  physics?:Dynamics; random:()=>number; tower:{x:number;z:number}; layers:number;
  /** Hold (fixed when the jaws close): signed pad offset along the bar's +length axis, height and yaw relative to the tool. */
  generation:number; source?:{p:Vec;yaw:number;q?:Quat;entry:Vec;entryYaw:number;entryTilt:number;entryRoll:number;along?:number;
    /** The bar's pose in the tool frame, fixed the moment the jaws close: the hand holds it rigidly. */
    rel?:{p:Vec;q:Quat};pushed?:number;stage?:number;times?:number[];layer?:number;slot?:number;
    /** The pushed bar as it actually came to rest, so the pinch matches its real pose. */
    after?:{p:Vec;yaw:number;L:Vec};
    /** The grip chosen for this bar, fixed for the whole pick. */
    grip?:GripPlan;
    /** Hand pose in which a bar is turned over and let go. */
    turn?:TurnPlan;
    /** Jaw opening that only loosens the grip, the bar still kept between the fingers. */
    slack?:number;
    /** The hand is at work on the floor, at true pace whatever the playback speed. */
    careful?:boolean}; released:boolean;
  /** Pads close to this half-gap on the held bar (narrower when it is gripped across its height). */
  gripGap?:number;
  /** The last fall happened during construction, so the tower is started afresh. */
  fallFromBuild?:boolean;
  /** False when no pick or turn left the hand room: it then must not press on loose bars. */
  handClear?:boolean;
  mode:'push'; side:number;
  /** Tilts of the pulling and pushing hands for the current extraction, and the layer of the last bar chosen. */
  pullTilt?:number; pushTilt?:number; lastLayer?:number;
  pushing:boolean; closed:boolean; recoveryHistory:number[]; blocked:number;
  removalScores?:{index:number;stable:boolean;motion:number}[];
  /** In-progress removal choice and its per-frame time budget in ms (Infinity: decide at once). */
  planner?:Generator<void,void,void>; planBudget:number;
  /** Velocity a just-released bar starts falling with; the physics adapter consumes it. */
  releaseKick?:{index:number;v:Vec;w:Vec};
  /** The arm's six joint angles as last commanded; the renderer draws exactly these. */
  joints?:Joints;
  /** Current pad half-gap; renderer and physics fingers both follow it. */
  jaw:number; nextRemovalCheck:number;
};
/** Yaw of a tower's even layers: 45 degrees to the line from the robot. */
export const towerYaw=(tower:{x:number;z:number}):number=>Math.atan2(-(tower.z-ROBOT_BASE.z),tower.x-ROBOT_BASE.x)+Math.PI/4;
/** Yaw of a layer's bars; odd layers cross even ones. */
export const layerYaw=(layer:number,tower:{x:number;z:number}=TOWER):number=>towerYaw(tower)+(layer%2?Math.PI/2:0);
/** Unit direction from slot 0 towards slot 2 in a layer. */
export const slotAxis=(layer:number,tower:{x:number;z:number}=TOWER):Vec=>barAxis(towerYaw(tower)-(layer%2?0:Math.PI/2));
export function placement(index:number, tower=TOWER):Placement {
  const layer=Math.floor(index/3),slot=index%3,offset=(slot-1)*SLOT,d=slotAxis(layer,tower);
  return {x:tower.x+d[0]*offset,z:tower.z+d[2]*offset,yaw:layerYaw(layer,tower),layer,slot};
}
/** Bars that may be taken. `worn`: the tower has few complete stories left, so only its top row is spared. */
export function eligibleBars(s:Sim,worn=false):number[] {
  const tower=s.bars.filter(b=>b.inTower);
  const layers=[...new Set(tower.map(b=>b.layer))];
  // A partial top row is not a story. Keep it and the highest complete story untouched.
  const highestCompleted=Math.max(-1,...layers.filter(layer=>tower.filter(b=>b.layer===layer).length===3));
  const spared=worn?Math.max(-1,...layers):highestCompleted;
  return s.bars.flatMap((b,i)=>b.inTower&&b.layer<spared?[i]:[]);
}
export function createSim(random=Math.random,rig:RigProfile=RIG):Sim {
  // A reproducible disorderly heap, already floor-adjacent, with no aligned supply columns.
  let seed=19371;
  const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const layers=reachableLayers(TOWER,rig),barCount=layers*3,rows=Math.ceil(barCount/12);
  const bars:Bar[]=Array.from({length:barCount},(_,i)=>{
    const col=i%12,row=Math.floor(i/12),yaw=(noise()-.5)*Math.PI*2;
    const pitch=(noise()-.5)*.55,roll=(noise()-.5)*.7;
    const cy=Math.cos(yaw/2),sy=Math.sin(yaw/2),cx=Math.cos(pitch/2),sx=Math.sin(pitch/2),cz=Math.cos(roll/2),sz=Math.sin(roll/2);
    return {p:[PILE.x+(col-5.5)*.065+(noise()-.5)*.04,.085+noise()*.08,PILE.z+(row-(rows-1)/2)*.07+(noise()-.5)*.05],yaw,pitch,roll,
      q:{x:sx*cy*cz+cx*sy*sz,y:cx*sy*cz-sx*cy*sz,z:cx*cy*sz+sx*sy*cz,w:cx*cy*cz-sx*sy*sz},visible:true,layer:-1,slot:-1,inTower:false};
  });
  return {t:0,phase:'settle',phaseT:0,placed:0,bars,plan:Array.from({length:barCount},(_,i)=>placement(i)),carry:false,tool:[...REST_TOOL],toolYaw:0,toolTilt:0,toolRoll:0,active:-1,moves:0,removalHistory:[],random,tower:{...TOWER},layers,generation:0,released:false,mode:'push',side:1,pushing:false,blocked:0,planBudget:Infinity,closed:false,recoveryHistory:[],jaw:GRIPPER_OPEN_HALF_GAP,nextRemovalCheck:0,rig};
}
/** Support-footprint margin at every layer, including the centre of mass above it. */
export function supportMargin(s:Sim,exclude:number):number {
  const remaining=s.bars.flatMap((b,i)=>b.inTower&&i!==exclude?[b]:[]);
  let margin=Infinity;
  for(let layer=0;layer<s.layers-1;layer++){
    const supports=remaining.filter(b=>b.layer===layer),above=remaining.filter(b=>b.layer>layer);
    if(!above.length)continue;
    if(!supports.length)return -1;
    // Measured along the layer's own axes: along the bars, and across them.
    const l=barAxis(layerYaw(layer,s.tower)),w=slotAxis(layer,s.tower);
    const mean=(d:Vec)=>above.reduce((v,b)=>v+b.p[0]*d[0]+b.p[2]*d[2],0)/above.length;
    for(const [d,half] of [[l,BAR.L/2],[w,BAR.W/2]] as [Vec,number][]){
      const at=supports.map(b=>b.p[0]*d[0]+b.p[2]*d[2]),c=mean(d);
      margin=Math.min(margin,c-Math.min(...at)+half,Math.max(...at)+half-c);
    }
  }
  return margin;
}
/**
 * Which slot direction beside a tower bar is empty (+1 towards slot 2, -1 towards slot 0,
 * 0 for neither), preferring the tower's outside.
 */
export function freeSide(s:Sim,b:Bar):number {
  const mates=new Set(s.bars.filter(x=>x!==b&&x.inTower&&x.layer===b.layer).map(x=>x.slot));
  const free=(dir:number)=>!mates.has(b.slot+dir);
  if(b.slot!==1)return b.slot===2?1:-1;
  return free(1)?1:free(-1)?-1:0;
}
export function strategicCandidates(s:Sim,worn=false):number[] {
  // One fingertip pushes the end while the other finger needs a free lane beside the bar:
  // outer bars always have one, a middle bar once a neighbour has been pulled.
  const all=eligibleBars(s,worn).filter(i=>{const b=s.bars[i];return !!b&&freeSide(s,b)!==0;});
  // Start just below the protected top story.  A short push there has far less
  // load above it than a deep support, while the completed top remains intact.
  // Each support margin walks the whole tower: work it out once per bar, not per comparison.
  const margins=new Map(all.map(i=>[i,supportMargin(s,i)])),m=(i:number)=>margins.get(i)??0;
  const margin=(i:number)=>m(i)>.01?1:0;
  const loose=(i:number)=>s.bars[i]?.loose?1:0;
  return all.sort((a,b)=>margin(b)-margin(a)||loose(b)-loose(a)||(s.bars[b]?.layer??0)-(s.bars[a]?.layer??0)||m(b)-m(a));
}
const smooth=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
/** Unit vector along a bar's +length axis for a yaw about +Y. */
export function barAxis(yaw:number):Vec { return [Math.cos(yaw),0,-Math.sin(yaw)]; }
const along=(o:Vec,d:Vec,distance:number,y=o[1]):Vec=>[o[0]+d[0]*distance,y,o[2]+d[2]*distance];
const up=(v:Vec,dy:number):Vec=>[v[0],v[1]+dy,v[2]];
/** The equivalent of `angle` (mod 2pi) closest to `ref`, so the wrist never spins the long way round. */
const nearestAngle=(angle:number,ref:number)=>angle+Math.round((ref-angle)/(2*Math.PI))*2*Math.PI;
const yawQuat=(yaw:number):Quat=>({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)});
export const qMul=(a:Quat,b:Quat):Quat=>({x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z});
const qConj=(q:Quat):Quat=>({x:-q.x,y:-q.y,z:-q.z,w:q.w});
export function qRot(q:Quat,v:Vec):Vec {
  const {x,y,z,w}=q,ix=w*v[0]+y*v[2]-z*v[1],iy=w*v[1]+z*v[0]-x*v[2],iz=w*v[2]+x*v[1]-y*v[0],iw=-x*v[0]-y*v[1]-z*v[2];
  return [ix*w+iw*-x+iy*-z-iz*-y,iy*w+iw*-y+iz*-x-ix*-z,iz*w+iw*-z+ix*-y-iy*-x];
}
/** Rotation whose columns are the given orthonormal axes. */
function qFromAxes(X:Vec,Y:Vec,Z:Vec):Quat {
  const [m00,m10,m20]=X,[m01,m11,m21]=Y,[m02,m12,m22]=Z,tr=m00+m11+m22;
  let q:Quat;
  if(tr>0){const r=Math.sqrt(1+tr)*2;q={w:r/4,x:(m21-m12)/r,y:(m02-m20)/r,z:(m10-m01)/r};}
  else if(m00>m11&&m00>m22){const r=Math.sqrt(1+m00-m11-m22)*2;q={w:(m21-m12)/r,x:r/4,y:(m01+m10)/r,z:(m02+m20)/r};}
  else if(m11>m22){const r=Math.sqrt(1+m11-m00-m22)*2;q={w:(m02-m20)/r,x:(m01+m10)/r,y:r/4,z:(m12+m21)/r};}
  else{const r=Math.sqrt(1+m22-m00-m11)*2;q={w:(m10-m01)/r,x:(m02+m20)/r,y:(m12+m21)/r,z:r/4};}
  const n=Math.hypot(q.x,q.y,q.z,q.w);return {x:q.x/n,y:q.y/n,z:q.z/n,w:q.w/n};
}
function qBlend(a:Quat,b:Quat,u:number):Quat {
  const sign=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w<0?-1:1;
  const v={x:a.x+(b.x*sign-a.x)*u,y:a.y+(b.y*sign-a.y)*u,z:a.z+(b.z*sign-a.z)*u,w:a.w+(b.w*sign-a.w)*u},n=Math.hypot(v.x,v.y,v.z,v.w);
  return {x:v.x/n,y:v.y/n,z:v.z/n,w:v.w/n};
}
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const scale=(a:Vec,k:number):Vec=>[a[0]*k,a[1]*k,a[2]*k];
const plus=(a:Vec,b:Vec):Vec=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const minus=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
/** A bar's length, height and width axes in the world. */
export function barAxes(b:{q?:Quat;yaw:number}):{L:Vec;H:Vec;W:Vec} {
  const q=b.q??yawQuat(b.yaw);return {L:qRot(q,[1,0,0]),H:qRot(q,[0,1,0]),W:qRot(q,[0,0,1])};
}
/** Heading of a bar's length axis, however it lies. */
const lengthYaw=(b:{q?:Quat;yaw:number})=>{const {L}=barAxes(b);return Math.hypot(L[0],L[2])>1e-6?yawOf(L):b.yaw;};
/** [time, tool point, tool yaw, carrying, tool tilt] */
/**
 * How fast the arm may move into a key: tool speed (m/s), joint speed (rad/s, for every
 * axis including the wrist turns) and a minimum time. Long swings take longer than short
 * hops, as on the real arm, instead of each move getting a fixed slice of the cycle.
 */
export type Pace={v:number;w:number;min:number};
export const TRAVEL:Pace={v:.7,w:1.1,min:.6};
export const APPROACH:Pace={v:.35,w:.8,min:.4};
/** The last few centimetres onto or off a bar. */
export const CAREFUL:Pace={v:.1,w:.5,min:.3};
export const PUSH:Pace={v:.045,w:.3,min:.7};
export const PULL:Pace={v:.12,w:.3,min:.8};
export const DWELL:Pace={v:1,w:1,min:.35};
/** Height above a grip or set-down where the hand slows to CAREFUL. */
const NEAR=.05;
/** Smoothstep peaks at 1.5x its mean speed: plan segment times against the peak. */
const PEAK=1.5;
/** A pose the hand moves into at `pace`; the flags hold for the move that starts here. */
type Key={p:Vec;yaw:number;tilt:number;roll?:number;pace:Pace;carry?:boolean;closed?:boolean;pushing?:boolean;
  /** The move into this key is point-to-point (joint-interpolated): free space, no straight-line path needed. */
  ptp?:boolean;
  /** A straight move, unless it would crawl through the wrist singularity: then point-to-point. */
  supple?:boolean};
/** Longest a "supple" move may take in a straight line, s. */
const CRAWL=4;
const turn=(a:number)=>Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));
/** Travel moves that turn A1 more than this swing round the base instead of cutting across it. */
const SWING=.3;
/**
 * Hand pose a fraction `u` along a move. Long travel swings round the robot like a joint move:
 * A1 turns, reach and height blend, and the hand keeps its heading relative to the arm. A straight
 * line between two sides of the robot would pass over, or through, its own base.
 */
export function pathPose(a:{p:Vec;yaw:number;tilt:number;roll?:number},b:{p:Vec;yaw:number;tilt:number;roll?:number;pace:Pace},u:number):{p:Vec;yaw:number;tilt:number;roll:number} {
  const tilt=mix(a.tilt,b.tilt,u),roll=mix(a.roll??0,b.roll??0,u);
  if(b.pace===TRAVEL){
    const ax=a.p[0]-ROBOT_BASE.x,az=a.p[2]-ROBOT_BASE.z,bx=b.p[0]-ROBOT_BASE.x,bz=b.p[2]-ROBOT_BASE.z;
    const fa=Math.atan2(-az,ax),fb=Math.atan2(-bz,bx),swing=Math.atan2(Math.sin(fb-fa),Math.cos(fb-fa));
    if(Math.abs(swing)>SWING){
      const r=mix(Math.hypot(ax,az),Math.hypot(bx,bz),u),f=fa+swing*u;
      const rel=nearestAngle(b.yaw-swing,a.yaw);
      return {p:[ROBOT_BASE.x+r*Math.cos(f),mix(a.p[1],b.p[1],u),ROBOT_BASE.z-r*Math.sin(f)],yaw:mix(a.yaw,rel,u)+swing*u,tilt,roll};
    }
  }
  return {p:[mix(a.p[0],b.p[0],u),mix(a.p[1],b.p[1],u),mix(a.p[2],b.p[2],u)],yaw:mix(a.yaw,b.yaw,u),tilt,roll};
}
export function segmentTime(a:{p:Vec;yaw:number;tilt:number;roll?:number},b:{p:Vec;yaw:number;tilt:number;roll?:number;pace:Pace},rig:RigProfile=RIG):number {
  // Walk the straight tool path and find each axis's steepest stretch: near the wrist
  // singularity A4 and A6 can swing far faster mid-move than their end poses suggest.
  // A smoothstep move runs at 6u(1-u) times its mean rate, so that is what each axis may not exceed.
  let joints=0,prev=solveIK(a.p,a.yaw,rig,a.tilt,undefined,a.roll??0);
  for(let n=1;n<=SAMPLES;n++){
    const u=n/SAMPLES,mid=(n-.5)/SAMPLES,q=pathPose(a,b,u);
    const ik=solveIK(q.p,q.yaw,rig,q.tilt,prev,q.roll),gain=6*mid*(1-mid)*SAMPLES;
    const step=Math.max(turn(ik.yaw-prev.yaw),Math.abs(ik.shoulder-prev.shoulder),Math.abs(ik.elbow-prev.elbow),
      Math.abs(ik.forearm-prev.forearm)/WRIST_SPEEDUP,Math.abs(ik.wrist-prev.wrist)/WRIST_SPEEDUP,Math.abs(ik.roll-prev.roll)/WRIST_SPEEDUP);
    joints=Math.max(joints,step*gain);prev=ik;
  }
  let distance=0,last=a.p;
  for(let n=1;n<=8;n++){const p=pathPose(a,b,n/8).p;distance+=Math.hypot(p[0]-last[0],p[1]-last[1],p[2]-last[2]);last=p;}
  return Math.max(b.pace.min,PEAK*distance/b.pace.v,joints/b.pace.w);
}
/** Path samples per move for the joint-speed check. */
const SAMPLES=96;
/** The wrist axes (A4-A6) may turn this much faster than the main axes. */
const WRIST_SPEEDUP=1.5;
/**
 * Pose the hand at time t (s) along the keys; returns the move under way. Move times are
 * fixed once per cycle in `times`, so later changes to the keys never make the arm skip.
 */
/** Joint end points of each point-to-point move, fixed when the move starts (keyed by its cycle's times). */
const ptpEnds=new WeakMap<number[],JointPath[]>();
const wrapNear=(angle:number,ref:number)=>ref+wrap(angle-ref);
/**
 * Point-to-point move time: every axis turns at a steady rate from start to end, the slowest
 * axis (wrist axes allowed WRIST_SPEEDUP faster) setting the pace, as on a real controller.
 */
function ptpTime(a:Joints,b:Joints,pace:Pace,rig:RigProfile):number {
  const main=Math.max(turn(b.yaw-a.yaw),Math.abs(b.shoulder-a.shoulder),Math.abs(b.elbow-a.elbow));
  const wristAxes=Math.max(Math.abs(b.forearm-a.forearm),Math.abs(b.wrist-a.wrist),Math.abs(b.roll-a.roll))/WRIST_SPEEDUP;
  // The tool tip still respects the pace's speed along the curved path it actually takes.
  let length=0,last=forwardKinematics(a,rig).p;
  for(let n=1;n<=16;n++){const p=forwardKinematics(lerpJoints(a,b,n/16),rig).p;length+=Math.hypot(p[0]-last[0],p[1]-last[1],p[2]-last[2]);last=p;}
  return Math.max(PEAK*Math.max(main,wristAxes)/pace.w,PEAK*length/pace.v,.05);
}
const lerpJoints=(a:Joints,b:Joints,u:number):Joints=>({yaw:mix(a.yaw,b.yaw,u),shoulder:mix(a.shoulder,b.shoulder,u),elbow:mix(a.elbow,b.elbow,u),
  forearm:mix(a.forearm,b.forearm,u),wrist:mix(a.wrist,b.wrist,u),roll:mix(a.roll,b.roll,u)});
/** A joint move through waypoints: `at` is the share of the time at which each is passed. */
type JointPath={points:Joints[];at:number[];time:number};
function jointPath(points:Joints[],pace:Pace,rig:RigProfile):JointPath {
  const legs=points.slice(1).map((b,i)=>ptpTime(points[i]!,b,pace,rig)),time=legs.reduce((a,b)=>a+b,0);let t=0;
  return {points,at:[0,...legs.map(l=>(t+=l)/time)],time};
}
/** Joints a fraction `u` along a path, corners rounded so the arm flows through its waypoints. */
function alongPath(path:JointPath,u:number):Joints {
  const at=(v:number)=>{let i=1;while(i<path.at.length-1&&v>path.at[i]!)i++;const a=path.at[i-1]!,b=path.at[i]!;return lerpJoints(path.points[i-1]!,path.points[i]!,Math.min(1,(v-a)/(b-a||1)));};
  if(path.points.length===2)return at(u);
  const w=Math.min(u,1-u,.08),n=8;let sum=at(u-w);
  for(let k=1;k<=n;k++)sum=lerpJoints(sum,at(u-w+2*w*k/n),1/(k+1));
  return sum;
}
/** The machine's moving parts, each named after the axis that turns it, on its fixed base. */
export type Link='Base'|'A1'|'A2'|'A3'|'A4'|'A5'|'A6';
type Capsule=[link:Link,from:Vec,to:Vec,radius:number];
/**
 * The arm's real outline, measured on the KUKA model at rest in the solver frame. The upper arm
 * runs 20 cm beside the arm's centre line and the wrist motors stick out behind the elbow, so
 * a stick figure through the joints would pass clear where the machine does not.
 */
const ARM:Capsule[]=[
  ['A2',[.19,.52,-.15],[.2,1.5,-.15],.08],
  ['A3',[-.02,1.64,0],[0,1.65,-.5],.08],['A3',[-.02,1.55,-.2],[-.02,1.55,-.36],.15],
  ['A4',[0,1.65,-.45],[0,1.65,-1.02],.07],
  ['A5',[-.07,1.65,-1.02],[.03,1.65,-1.02],.075],['A5',[0,1.65,-1.02],[0,1.65,-1.13],.08],
  ['A6',[0,1.65,-1.13],[0,1.65,-1.31],.05],
];
/** World position of a point on a link, given at rest. */
function linkPoint(link:Capsule[0],p:Vec,q:Joints,rig:RigProfile):Vec {
  const W=rig.wrist;let v=p;
  if(link==='Base')return [ROBOT_BASE.x+v[0]*ROBOT_SCALE,ROBOT_BASE.y+v[1]*ROBOT_SCALE,ROBOT_BASE.z+v[2]*ROBOT_SCALE];
  if(link==='A1')return linkPoint('Base',plus(ry(minus(v,rig.yaw),q.yaw),rig.yaw),q,rig);
  if(link==='A6')v=plus(rz(minus(v,W),-q.roll),W);
  if(link==='A5'||link==='A6')v=plus(rx(minus(v,W),q.wrist),W);
  if(link!=='A2'&&link!=='A3')v=plus(rz(minus(v,W),-q.forearm),W);
  if(link!=='A2')v=plus(rx(minus(v,rig.elbow),q.elbow),rig.elbow);
  v=plus(rx(minus(v,rig.shoulder),q.shoulder),rig.shoulder);
  v=plus(ry(minus(v,rig.yaw),q.yaw),rig.yaw);
  return [ROBOT_BASE.x+v[0]*ROBOT_SCALE,ROBOT_BASE.y+v[1]*ROBOT_SCALE,ROBOT_BASE.z+v[2]*ROBOT_SCALE];
}
/** Where a link's rest frame has gone, for shapes given at rest. */
export function linkPose(link:Link,q:Joints,rig:RigProfile=RIG):{p:Vec;q:Quat} {
  const p=linkPoint(link,[0,0,0],q,rig),axis=(v:Vec)=>scale(minus(linkPoint(link,v,q,rig),p),1/ROBOT_SCALE);
  return {p,q:qFromAxes(axis([1,0,0]),axis([0,1,0]),axis([0,0,1]))};
}
/** Top of the standing tower, leaving out the bar in hand. */
const towerTop=(s:Sim)=>s.bars.reduce((top,b,i)=>b.inTower&&i!==s.active?Math.max(top,b.p[1]+BAR.H/2):top,0);
/**
 * How far the arm (and a bar it holds, as points in the hand's frame) reaches into the tower,
 * taken as a solid column up to `top`: 0 when clear. The fingers are left out: they work inside it.
 */
export function armInTower(tower:{x:number;z:number},top:number,q:Joints,rig:RigProfile=RIG,load:Vec[]=[],margin=.006):number {
  if(top<=0)return 0;
  const yaw=towerYaw(tower),c=Math.cos(yaw),sn=Math.sin(yaw);let depth=0;
  const test=(p:Vec,r:number)=>{
    const dx=p[0]-tower.x,dz=p[2]-tower.z,gap=[Math.abs(dx*c-dz*sn)-TOWER_HALF,Math.abs(dx*sn+dz*c)-TOWER_HALF,p[1]-top];
    const outside=Math.hypot(...gap.map(g=>Math.max(0,g))),d=outside>0?outside:Math.max(...gap);
    depth=Math.max(depth,r+margin-d);
  };
  for(const [link,a,b,r] of ARM){
    const p=linkPoint(link,a,q,rig),e=linkPoint(link,b,q,rig),n=Math.ceil(Math.hypot(...minus(e,p))/.06);
    for(let i=0;i<=n;i++)test(plus(scale(p,1-i/n),scale(e,i/n)),r);
  }
  if(load.length){const f=forwardKinematics(q,rig),T=qFromAxes(f.j,scale(f.t,-1),cross(f.j,scale(f.t,-1)));for(const l of load)test(plus(f.p,qRot(T,l)),.03);}
  return depth;
}
/** Points along the bar in hand, in the hand's frame. */
function heldPoints(s:Sim):Vec[] {
  const b=s.bars[s.active];if(!b||!s.carry)return [];
  const inv=qConj(toolQuat(s.toolYaw,s.toolTilt,s.toolRoll)),c=minus(b.p,s.tool),{L}=barAxes(b);
  return [-.055,0,.055].map(d=>qRot(inv,plus(c,scale(L,d))));
}
/** Radius at which the hand passes between the robot and its tower, a held bar across the way. */
const TUCK=.735;
/**
 * A joint move that keeps the arm out of the standing tower. Straight if it can; otherwise up
 * and over it, or tucked in close to the robot, past the tower's near side.
 */
function clearPath(s:Sim,a:Joints,b:Joints,pace:Pace):JointPath {
  const rig=s.rig,top=towerTop(s),load=heldPoints(s);
  const direct=jointPath([a,b],pace,rig);if(!top)return direct;
  // Judge a path by its samples inside the tower; the ends are where the work is, so not theirs.
  const inside=(path:JointPath)=>{let n=0;for(let i=1;i<40;i++)if(armInTower(s.tower,top,alongPath(path,i/40),rig,load)>0)n++;return n;};
  let best=direct,hits=inside(direct);if(!hits)return best;
  const pose=(from:Joints,radius:number|undefined,y:number):Joints|undefined=>{
    const p=forwardKinematics(from,rig).p,dx=p[0]-ROBOT_BASE.x,dz=p[2]-ROBOT_BASE.z,r=Math.hypot(dx,dz)||1,k=(radius??r)/r;
    const at:Vec=[ROBOT_BASE.x+dx*k,y,ROBOT_BASE.z+dz*k];if(!canReachPose(at,0,0,rig))return undefined;
    // Jaws along the radius: the bar they hold then lies across it, clear of robot and tower.
    const face=yawOf([dx/r,0,dz/r]);let pick:Joints|undefined,turnBy=Infinity;
    for(const yaw of [face,face+Math.PI]){
      const q=solveIK(at,yaw,rig),w={...q,yaw:wrapNear(q.yaw,from.yaw),forearm:wrapNear(q.forearm,from.forearm),roll:wrapNear(q.roll,from.roll)},d=Math.abs(w.roll-from.roll)+Math.abs(w.forearm-from.forearm);
      if(d<turnBy){turnBy=d;pick=w;}
    }
    return pick;
  };
  const y=(q:Joints)=>forwardKinematics(q,rig).p[1],mid=(v:number)=>Math.min(1.45,Math.max(.55,v));
  const over=top+.34,upA=pose(a,undefined,Math.max(over,y(a))),upB=pose(b,undefined,Math.max(over,y(b)));
  const inA=pose(a,TUCK,mid(y(a))),inB=pose(b,TUCK,mid(y(b))),highA=pose(a,TUCK,mid(top+.2)),highB=pose(b,TUCK,mid(top+.2));
  for(const way of [[upA],[upB],[upA,upB],[inA],[inB],[inA,inB],[highA,inB],[inA,highB],[highA,highB],[upA,inB],[inA,upB],[upA,highA,inB],[inA,highB,upB]]){
    if(way.some(q=>!q))continue;
    const points=[a];
    for(const q of [...way as Joints[],b]){const l=points.at(-1)!;points.push({...q,yaw:wrapNear(q.yaw,l.yaw),forearm:wrapNear(q.forearm,l.forearm),roll:wrapNear(q.roll,l.roll)});}
    const path=jointPath(points,pace,rig),n=inside(path);
    if(n<hits||n===hits&&path.time<best.time){best=path;hits=n;}
    if(!hits&&best.points.length<=3)break;
  }
  return best;
}
function animate(s:Sim,keys:Key[],t:number,times:number[]):{seg:number;u:number;done:boolean} {
  let start=0;
  const ends=ptpEnds.get(times)??[];ptpEnds.set(times,ends);
  for(let i=0;i<keys.length-1;i++){
    const a=keys[i]!,b=keys[i+1]!,last=i===keys.length-2;
    if(times[i]===undefined){
      const straight=b.ptp?Infinity:segmentTime(a,b,s.rig);
      if(b.ptp||b.supple&&straight>CRAWL){
        // Free-space move: interpolate the joints, not the tool. It starts on the arm's actual
        // wrist branch and ends on the bent-down one, so no axis ever spins through the singularity.
        const ja=solveIK(a.p,a.yaw,s.rig,a.tilt,s.joints,a.roll??0),free=solveIK(b.p,b.yaw,s.rig,b.tilt,undefined,b.roll??0);
        const jb={...free,yaw:wrapNear(free.yaw,ja.yaw),forearm:wrapNear(free.forearm,ja.forearm),roll:wrapNear(free.roll,ja.roll)};
        ends[i]=clearPath(s,ja,jb,b.pace);times[i]=Math.max(b.pace.min,ends[i]!.time);
      }else times[i]=straight;
    }
    const duration=times[i]!;
    if(t<start+duration||last){
      const u=smooth((t-start)/duration),end=ends[i];
      if(end){
        const q=alongPath(end,u);
        const f=forwardKinematics(q,s.rig),o=exactToolAngles(f.t,f.j,s.toolYaw);
        s.tool=f.p;s.toolYaw=o.yaw;s.toolTilt=o.tilt;s.toolRoll=o.roll;s.joints=q;
      }else{
        const q=pathPose(a,b,u);s.tool=q.p;s.toolYaw=q.yaw;s.toolTilt=q.tilt;s.toolRoll=q.roll;
        s.joints=solveIK(q.p,q.yaw,s.rig,q.tilt,s.joints,q.roll);
      }
      s.carry=!!a.carry;s.closed=!!a.closed;s.pushing=!!a.pushing;
      return {seg:i,u,done:last&&t>=start+duration};
    }
    start+=duration;
  }
  return {seg:0,u:0,done:true};
}
/** Chain tool yaws so each key turns the wrist the short way from the one before. */
function chainYaws(keys:Key[]):Key[] { for(let i=1;i<keys.length;i++){const a=keys[i-1],b=keys[i];if(a&&b)b.yaw=nearestAngle(b.yaw,a.yaw);} return keys; }
/** Jaws straddle the bar width, so the bar's length axis is 90 degrees from the tool yaw. */
const BAR_FROM_TOOL=-Math.PI/2;
/**
 * Carry `b` rigidly in the hand: its pose in the tool frame is fixed the moment the jaws close,
 * so the bar turns only as the wrist turns. `canonical` (with `u` from 0 to 1) seats it
 * square in the jaws over the lift, absorbing any settling since the grip was planned.
 */
function hold(s:Sim,b:Bar,canonical?:{p:Vec;q:Quat},u=1) {
  const source=s.source;if(!source)return;
  const T=toolQuat(s.toolYaw,s.toolTilt,s.toolRoll),inv=qConj(T);
  if(!source.rel){
    const q=b.q??yawQuat(b.yaw);source.rel={p:qRot(inv,minus(b.p,s.tool)),q:qMul(inv,q)};
    const {L}=barAxes(b);source.along=dot(minus(s.tool,b.p),L);
  }
  let {p,q}=source.rel;
  if(canonical&&u>0){q=qBlend(q,canonical.q,u);p=p.map((v,i)=>mix(v,canonical.p[i]??0,u)) as Vec;}
  b.q=qMul(T,q);b.p=plus(s.tool,qRot(T,p));b.yaw=lengthYaw(b);
}
function rememberSource(s:Sim,b:Bar) {s.source={p:[...b.p],layer:b.layer,slot:b.slot,entry:[...s.tool],entryYaw:s.toolYaw,entryTilt:s.toolTilt,entryRoll:s.toolRoll,yaw:lengthYaw(b),...(b.q?{q:{...b.q}}:{})};s.released=false;}
/** Closed pad centre along the bar's length axis, measured from its centre. */
function padAlong(s:Sim,b:Bar):number {
  const {t}=toolAxes(s.toolYaw,s.toolTilt,s.toolRoll),d=barAxis(b.yaw),pad=[s.tool[0]+t[0]*BAR.H/2,0,s.tool[2]+t[2]*BAR.H/2];
  return (pad[0]!-b.p[0])*d[0]+(pad[2]!-b.p[2])*d[2];
}
/** Real bars vary in height: in each layer the outer bar nearest the robot is a hair thinner, so it carries no load. */
export function isLoose(_tower:{x:number;z:number},_p:Placement):boolean {
  // Construction uses uniform, full-height support contacts.  A deliberately
  // under-height bar made the completed tower lean before deconstruction began.
  return false;
}
function release(s:Sim,b:Bar,p:Placement,centre:Vec,yaw:number) {
  if(s.released)return;
  // Square it on its slot as held: a bar picked up upside down goes down upside down.
  const flipped=barAxes(b).H[1]<0;
  b.p=[...centre];b.yaw=yaw;b.q=flipped?qMul(yawQuat(yaw),{x:1,y:0,z:0,w:0}):yawQuat(yaw);
  b.layer=p.layer;b.slot=p.slot;b.inTower=true;s.released=true;b.loose=false;
}
/**
 * Set-down and push-home poses for a bar held `offset` from its centre. The held end
 * faces the robot; the bar lands NUDGE further out so the fingers stay clear of its
 * neighbours' ends, then the closed hand's tab pushes it home.
 */
export function settlePoses(p:{x:number;z:number;yaw:number},offset:number,toolY:number) {
  const toRobot=barAxis(p.yaw),c:Vec=[p.x,toolY,p.z];
  const faces=toRobot[0]*(ROBOT_BASE.x-p.x)+toRobot[2]*(ROBOT_BASE.z-p.z)>=0;
  const d:Vec=faces?toRobot:[-toRobot[0],0,-toRobot[2]];
  // Bar yaw whose +axis times sign(offset) points at the held end.
  const barYaw=(faces?p.yaw:p.yaw+Math.PI)+(offset<0?Math.PI:0);
  const reach=Math.abs(offset),end=BAR_CONTACT.L/2;
  const set=along(c,d,NUDGE+reach),clear=up(set,.06);
  // The jaws turn along the bar, so the leading closed finger meets its end on the centre line.
  const lead=end+GRIPPER_FINGER_RADIUS+FINGER_SPREAD;
  const outLow=along(c,d,lead+NUDGE+.015),outHigh=[outLow[0],clear[1],outLow[2]] as Vec;
  const home=along(c,d,lead);
  return {barYaw,centre:along(c,d,NUDGE,toolY-BAR.H/2),set,clear,outHigh,outLow,home,pushYaw:yawOf(d)};
}
/**
 * Friction of the selected bar while it is slid: extracted, or pushed home after a set-down.
 * Full friction shears the whole compliant stack with it, so bars spring back short or ride along.
 */
export const SLIDE_FRICTION=.04;
export const BAR_FRICTION=.62;
/** Closed fingers sit this far either side of the tool along the jaw axis. */
export const FINGER_SPREAD=GRIPPER_CLOSED_HALF_GAP+GRIPPER_FINGER_RADIUS;
/** Yaw of a horizontal unit vector, the inverse of barAxis. */
export const yawOf=(d:Vec)=>Math.atan2(-d[2],d[0]);
/** Tool yaw that points a horizontal tool along unit `d`; its jaws then open horizontally across it. */
export const toolYawFacing=(d:Vec)=>yawOf(d)-Math.PI/2;
function stepBuild(s:Sim) {
  if(s.active<0){
    const plans=new Map<number,GripPlan>();
    s.bars.forEach((b,i)=>{if(b.inTower)return;const g=gripPlan(b,s.toolYaw,s.rig);if(g&&canReachPose(g.tool,g.yaw,g.tilt,s.rig))plans.set(i,g);});
    const candidates=[...plans.keys()];
    // Recover the topmost bar the hand can take without landing on its neighbours, leaving the rest
    // of the pile untouched.
    // Bars the finished tower will screen from the arm come first, while it is still low.
    const top=towerTop(s),screened=new Map(candidates.map(i=>[i,pickInTower(s,plans.get(i)!,FULL_HEIGHT)>0]));
    candidates.sort((a,b)=>Number(screened.get(b))-Number(screened.get(a))||(s.bars[b]?.p[1]??0)-(s.bars[a]?.p[1]??0));
    let i=candidates[0],grip:GripPlan|undefined,cost=Infinity,tried=0;if(i===undefined){s.phase='remove';s.phaseT=0;return;}
    for(const k of candidates){
      const g=gripPlan(s.bars[k]!,s.toolYaw,s.rig,s.bars);if(!g)continue;
      // Never reach through the tower while any bar can be had without.
      const c=(pickInTower(s,g,top)>0?100:0)+g.overlap;
      if(c<cost){cost=c;grip=g;i=k;}
      if(!cost||++tried>=PICK_CHOICES&&cost<100)break;
    }
    const bar=s.bars[i];if(!bar)return;s.active=i;rememberSource(s,bar);
    if(grip)s.source!.grip=grip;
    s.handClear=grip?.overlap===0;
    s.recoveryHistory.push(i);
  }
  const b=s.bars[s.active],source=s.source;if(!b||!source)return;
  const g=source.grip;if(!g){finishActive(s);return;}
  // Every bar goes into the tower stamped face up. One lying on its side is turned stamp-up in the
  // air and let go just above clear floor; one upside down is first laid on its side the same way.
  // (Tipping with a fingertip is no good: on its flank a bar offers the push only 47 mm of height,
  // too little to tip 6 kg at 0.5 friction, and the finger rides up and presses it into the floor.)
  // A bar gripped on its side is never squared inside the jaws: it keeps being turned until it lands flat.
  if(g.side&&(b.rights??0)>=RIGHT_TRIES&&!b.stuck){b.rights=0;}
  if((b.rights??0)<RIGHT_TRIES){
    const upside=!g.side&&barAxes({...b,...(source.q?{q:source.q}:{})}).H[1]<0;
    if(g.side){turnActive(s,g,'H');return;}
    if(upside){turnActive(s,g,'W');return;}
  }
  // Construction keeps nominal slots: copying each layer's drift into the next would compound a lean.
  placeActive(s,clearPlacement(s,placement(s.placed,s.tower)),()=>{s.placed++;if(s.placed>=s.layers*3)s.phase='remove';});
}
/** Side gap kept from a neighbour already in the layer. */
const SIDE_GAP=.002;
/**
 * The nominal slot, moved out just enough to clear the neighbours actually in its layer: bars
 * drift a few millimetres as they are pushed home, and a bar released overlapping one is shoved
 * off the stack.
 */
function clearPlacement(s:Sim,p:Placement):Placement {
  const axis=slotAxis(p.layer,s.tower),out=Math.sign(p.slot-1);
  if(!out)return p;
  let shift=0;
  for(const b of s.bars){
    if(!b.inTower||b.layer!==p.layer||b===s.bars[s.active])continue;
    const d=(p.x+axis[0]*shift-b.p[0])*axis[0]+(p.z+axis[2]*shift-b.p[2])*axis[2],need=BAR_CONTACT.W+SIDE_GAP;
    if(Math.sign(d)!==-out&&Math.abs(d)<need)shift+=out*(need-Math.abs(d));
  }
  return shift?{...p,x:p.x+axis[0]*shift,z:p.z+axis[2]*shift}:p;
}
/** Height of a finished tower. */
const FULL_HEIGHT=32*BAR.H;
/** How far the arm reaches into a tower of height `top` while taking a bar as `g` plans. */
function pickInTower(s:Sim,g:GripPlan,top:number):number {
  return Math.max(...[0,NEAR].map(d=>armInTower(s.tower,top,solveIK(plus(g.tool,scale(g.up,d)),g.yaw,s.rig,g.tilt,undefined,g.roll),s.rig)));
}
/** Topmost bars considered for each pick, in search of one the hand fits around. */
const PICK_CHOICES=30;
/** Distance from a point to a bar's box. */
function barDistance(b:Bar,axes:{L:Vec;H:Vec;W:Vec},p:Vec):number {
  const d=minus(p,b.p),q=[Math.abs(dot(d,axes.L))-BAR.L/2,Math.abs(dot(d,axes.H))-BAR.H/2,Math.abs(dot(d,axes.W))-BAR.W/2];
  return Math.hypot(...q.map(v=>Math.max(0,v)));
}
/** How many of `bars` the open hand (fingers, then housing) touches with its tool point at `tool`. */
function handOverlap(bars:Bar[],tool:Vec,pose:{yaw:number;tilt:number;roll:number}):number {
  const {t,j}=toolAxes(pose.yaw,pose.tilt,pose.roll),tip=fingertipDepth(GRIPPER_OPEN_HALF_GAP),spread=GRIPPER_OPEN_HALF_GAP+GRIPPER_FINGER_RADIUS;
  const points:[Vec,number][]=[];
  for(const d of [tip-GRIPPER_FINGER_RADIUS,0,-.035,-.07])for(const side of [-1,1])
    // Open, and closed on the bar: a neighbour leaning into the jaws would be squeezed.
    for(const w of [spread,GRIPPER_CLOSED_HALF_GAP+GRIPPER_FINGER_RADIUS])points.push([plus(plus(tool,scale(t,d)),scale(j,side*w)),GRIPPER_FINGER_RADIUS]);
  for(const d of [.12,.18,.25,.33])points.push([plus(tool,scale(t,-d)),.05]);
  let count=0;
  for(const b of bars){const axes=barAxes(b);if(points.some(([p,r])=>barDistance(b,axes,p)<r+.001))count++;}
  return count;
}
/** Hand leans tried about the jaw axis, and the least A5 bend allowed at a grip. */
const LEANS=[0,.15,-.15,.3,-.3,.45,-.45],MIN_BEND=.3;
/** Turns in the air before an upside-down bar is placed as it lies. */
const RIGHT_TRIES=5;
type GripPlan={tool:Vec;yaw:number;tilt:number;roll:number;up:Vec;jaw:Vec;along:number;depth:number;gap:number;
  /** Bar pose in the hand once seated square; `turned` also stands a side-gripped bar on its base. */
  rel:{p:Vec;q:Quat};turned:Quat;side:boolean;
  /** Neighbouring bars the open hand would land on. */
  overlap:number};
/**
 * End grip matched to how the bar actually lies: the tool comes down the bar face that points
 * most upward, its jaws across the bar. A bar on its base (either way up) is held across its
 * width; one on its side across its height, and `side` marks it for turning over first.
 */
function gripPlan(b:Bar,refYaw:number,rig:RigProfile,others:Bar[]=[]):GripPlan|undefined {
  const about=others.filter(x=>x!==b&&Math.hypot(x.p[0]-b.p[0],x.p[2]-b.p[2])<.5);
  const {L,H,W}=barAxes(b);
  const faces=[{u:H,j:W,depth:BAR.H,side:false},{u:scale(H,-1),j:W,depth:BAR.H,side:false},{u:W,j:H,depth:BAR.W,side:true},{u:scale(W,-1),j:H,depth:BAR.W,side:true}];
  const face=faces.reduce((a,c)=>c.u[1]>a.u[1]?c:a);
  let best:GripPlan|undefined,score=-Infinity;
  for(const e of [1,-1])for(const lean of LEANS){
    const along=END_GRIP_ALONG*e,tool=plus(plus(b.p,scale(L,along)),scale(face.u,face.depth/2));
    // Turning the hand about its jaw axis keeps the pads square on the bar's flanks; a slight
    // lean keeps the wrist off its singularity (tool in line with the forearm).
    const k=cross(face.j,face.u),t=plus(scale(face.u,-Math.cos(lean)),scale(k,Math.sin(lean)));
    const angles=toolAngles(t,face.j,refYaw),bend=Math.abs(solveIK(tool,angles.yaw,rig,angles.tilt,undefined,angles.roll).wrist);
    const reach=canReachPose(tool,angles.yaw,angles.tilt,rig)&&bend>MIN_BEND;
    // Prefer a reachable end, then the higher one (fingers clear of the floor), the nearer, and the squarer.
    const near=-Math.hypot(tool[0]-ROBOT_BASE.x,tool[2]-ROBOT_BASE.z);
    const overlap=reach&&about.length?handOverlap(about,tool,angles):0;
    const sc=(reach?10:0)+tool[1]*20+near*.1-Math.abs(lean)*2-overlap*4;
    if(sc>score){
      score=sc;
      const T=toolQuat(angles.yaw,angles.tilt,angles.roll),inv=qConj(T),q=qMul(inv,b.q??yawQuat(b.yaw));
      best={tool,...angles,up:face.u,jaw:face.j,along,depth:face.depth,gap:face.side?BAR.H/2:GRIPPER_CLOSED_HALF_GAP,
        rel:{p:qRot(inv,minus(b.p,tool)),q:seatQuat(q,false)},turned:seatQuat(q,face.side),side:face.side,overlap};
    }
  }
  return best;
}
/**
 * Nearest square seating of a bar in the jaws: each bar axis snapped to a tool axis, so a level
 * hand holds it level. With `side`, a side-lying bar is turned onto its base in the jaws instead.
 */
function seatQuat(rel:Quat,side:boolean):Quat {
  const axes=[qRot(rel,[1,0,0]),qRot(rel,[0,1,0]),qRot(rel,[0,0,1])];
  const snap=(v:Vec):Vec=>{const k=[0,1,2].reduce((a,c)=>Math.abs(v[c]??0)>Math.abs(v[a]??0)?c:a,0),o:Vec=[0,0,0];o[k]=Math.sign(v[k]??1)||1;return o;};
  let [X,Y]=[snap(axes[0]!),snap(axes[1]!)];
  if(side){
    // Height up the tool, length kept: squared onto its base in the jaws.
    Y=[0,1,0];X=Math.abs(X[1])>0?snap([axes[0]![0],0,axes[0]![2]]):X;
  }
  return qFromAxes(X,Y,cross(X,Y));
}
const clampHeight=(v:Vec,rig:RigProfile,y:number):Vec=>[v[0],Math.min(maxToolHeight(v[0],v[2],rig)-.01,y),v[2]];
/** Seat and level yaw for carrying a bar gripped per `g`. */
function carryFrame(g:GripPlan,turn:boolean) {
  const q=turn?g.turned:g.rel.q,seated=qRot(q,[1,0,0]),sign=Math.sign(seated[2])||1;
  // Levelling the hand keeps its jaws on the same heading, so the bar barely turns on the way up.
  const {j}=toolAxes(g.yaw,g.tilt,g.roll),jh:Vec=[j[0],0,j[2]];
  const levelYaw=nearestAngle(Math.hypot(jh[0],jh[2])>.3?yawOf(jh):g.yaw,g.yaw);
  const depth=turn?BAR.H:g.depth;
  return {canonical:{q,p:[0,-depth/2,-g.along*sign] as Vec},barFromTool:sign>0?BAR_FROM_TOOL:-BAR_FROM_TOOL,levelYaw,sign};
}
/** Entry, descent onto the bar along its upward face, grip, and the lift that levels it. */
function pickKeys(s:Sim,source:NonNullable<Sim['source']>,g:GripPlan,levelYaw:number,lift:Vec):Key[] {
  const hand={yaw:g.yaw,tilt:g.tilt,roll:g.roll},near=plus(g.tool,scale(g.up,NEAR)),held={carry:true,closed:true};
  return [
    {p:source.entry,yaw:source.entryYaw,tilt:source.entryTilt,roll:source.entryRoll,pace:TRAVEL},
    {p:lift,...hand,pace:TRAVEL,ptp:true},
    {p:near,...hand,pace:APPROACH,supple:true},
    {p:g.tool,...hand,pace:CAREFUL,closed:true},                     // jaws close on the bar end
    {p:g.tool,...hand,pace:DWELL,...held},
    {p:near,...hand,pace:CAREFUL,...held},                          // SEG_LIFT: straight off the pile
    {p:lift,yaw:levelYaw,tilt:0,pace:APPROACH,...held,ptp:true},    // the wrist levels the bar
  ];
}
const SEG_LIFT=5;
function finishActive(s:Sim){s.phaseT=0;s.active=-1;s.closed=false;s.pushing=false;s.carry=false;delete s.source;delete s.gripGap;}
/** End-grip carry of s.active from s.source onto placement p, then a short push home. */
function placeActive(s:Sim,p:Placement,done:()=>void) {
  const b=s.bars[s.active],source=s.source;if(!b||!source)return;
  const g=source.grip;if(!g)return;
  // Last resort for a bar that keeps landing on its side: square it onto its base in the jaws.
  const {canonical,barFromTool,levelYaw}=carryFrame(g,g.side),pick=g.tool,offset=g.along;
  const toolY=placementToolY(s,p),pose=settlePoses(p,offset,toolY);
  // Jaws are symmetric: turn them along the bar by the shorter quarter turn.
  const placeYaw=nearestAngle(pose.barYaw-barFromTool,levelYaw),pushYaw=pose.pushYaw+Math.round((placeYaw-pose.pushYaw)/Math.PI)*Math.PI;
  const lift=clampHeight(pick,s.rig,Math.max(pick[1]+.32,toolY+.25));
  const above=clampHeight(pose.set,s.rig,toolY+.15);
  // Travel at lift height, then descend vertically: a diagonal path would plough through the scatter.
  const over=clampHeight(pose.set,s.rig,Math.max(lift[1],above[1]));
  const held={carry:true,closed:true};
  const {seg,u,done:finished}=animate(s,chainYaws([
    ...pickKeys(s,source,g,levelYaw,lift),
    {p:over,yaw:placeYaw,tilt:0,pace:TRAVEL,...held,ptp:true},
    {p:above,yaw:placeYaw,tilt:0,pace:APPROACH,...held},
    {p:up(pose.set,NEAR),yaw:placeYaw,tilt:0,pace:APPROACH,...held},
    {p:pose.set,yaw:placeYaw,tilt:0,pace:CAREFUL,...held},
    {p:pose.set,yaw:placeYaw,tilt:0,pace:DWELL},                     // SEG_RELEASE: jaws open
    {p:pose.clear,yaw:placeYaw,tilt:0,pace:APPROACH},
    {p:pose.outHigh,yaw:pushYaw,tilt:0,pace:APPROACH,closed:true},
    {p:pose.outLow,yaw:pushYaw,tilt:0,pace:CAREFUL,closed:true,pushing:true},
    // The leading fingertip slides the bar home; physics gives the fingers to this bar alone.
    {p:pose.home,yaw:pushYaw,tilt:0,pace:PUSH,closed:true},
    {p:pose.outLow,yaw:pushYaw,tilt:0,pace:APPROACH},
    {p:clampHeight(pose.outLow,s.rig,toolY+.15),yaw:pushYaw,tilt:0,pace:APPROACH},
  ]),s.phaseT,source.times??=[]);
  // Any settling since the grip was planned is taken up while the bar comes off the pile.
  const SEG_RELEASE=11,seat=seg>SEG_LIFT?1:seg===SEG_LIFT?u:0;
  s.gripGap=g.gap;
  if(s.carry)hold(s,b,canonical,seat);
  if(seg>=SEG_RELEASE)release(s,b,p,pose.centre,pose.barYaw);
  if(finished){finishActive(s);done();}
}
/**
 * How the bar slopes as it is set down, best first. Onto its base (H) the hand leans below level by
 * this much, and the bar tips off it. Onto its flank (W) the bar would roll over a finger drawn from
 * under its side, upside down again: instead its far end is lowered until it touches, and the finger
 * slides out along the bar, letting the held end down.
 */
const SET_LEAN={H:[.75,.65,.55,.45,.35,.2,0],W:[.1,.15,.2,.25,.3,.35,.4,.45,.5,.55,.6]};
/** The bar's low edge is brought this close to the floor before the jaws open, and no part of the hand comes nearer than the next. */
const SET_GAP=.003,HAND_GAP=.006;
/** Extra heights tried where the arm cannot come that low. */
const SET_RAISE=[0,.03,.06,.1,.15];
/** How far the open hand draws back to let the bar slide off its lower finger. */
const SET_BACK=.09;
/**
 * Lift a bar, turn it in the air and set it down on clear floor on the face wanted: `H` stamped
 * face up, `W` on its side (an upside-down bar, which is then turned again). The hand stays beside
 * the bar and leans, so the bar's far edge (or far end, `SET_LEAN`) comes down to the slab. The jaws
 * open, the bar settles on the lower finger, and as the hand draws back it slides off and tips over
 * its own edge.
 */
function turnActive(s:Sim,g:GripPlan,target:'H'|'W') {
  const b=s.bars[s.active],source=s.source;if(!b||!source)return;
  const {canonical,levelYaw}=carryFrame(g,false);
  let plan=source.turn;
  if(!plan){
    // The nearest clear floor where the whole hand, not just the bar, comes down beside the others.
    const others=s.bars.filter(x=>x!==b);let fewest=Infinity;
    for(const spot of dropSpots(s,b)){
      const option=turnPlan(s,spot,canonical,levelYaw,target);if(!option)continue;
      // Clear of the tower at full height too, or the turned bar would be screened behind it later.
      const blocked=[0,.25].some(d=>armInTower(s.tower,FULL_HEIGHT,solveIK(up(option.tool,d),option.yaw,s.rig,option.tilt,undefined,option.roll),s.rig)>0);
      const overlap=handOverlap(others,option.tool,option)+(blocked?100:0);
      if(overlap<fewest){fewest=overlap;plan=option;}
      if(!overlap)break;
    }
    if(!plan){b.rights=RIGHT_TRIES;b.stuck=true;finishActive(s);return;}
    source.turn=plan;if(fewest>0)s.handClear=false;
  }
  const lift=clampHeight(g.tool,s.rig,g.tool[1]+.32),held={carry:true,closed:true},hand={yaw:plan.yaw,tilt:plan.tilt,roll:plan.roll};
  const back=plus(plan.tool,scale(plan.back,SET_BACK)),SEG_SET=10;
  const {seg,u,done}=animate(s,chainYaws([
    ...pickKeys(s,source,g,levelYaw,lift),
    {p:up(plan.tool,.25),...hand,pace:TRAVEL,...held,ptp:true},
    {p:up(plan.tool,NEAR),...hand,pace:APPROACH,...held},
    {p:plan.tool,...hand,pace:CAREFUL,...held},
    {p:plan.tool,...hand,pace:DWELL},                               // SEG_SET: jaws open
    {p:plan.tool,...hand,pace:DWELL},                               // the bar settles on the lower finger
    {p:back,...hand,pace:target==='W'?SLIDE_OUT:CAREFUL},           // and slides off it
    {p:back,...hand,pace:DWELL},
    {p:up(back,.2),...hand,pace:APPROACH},
  ]),s.phaseT,source.times??=[]);
  s.gripGap=g.gap;
  if(s.carry)hold(s,b,canonical,seg>SEG_LIFT?1:seg===SEG_LIFT?u:0);
  // Let go: from here the fingers are solid to this bar (`settingDown`) and the hand keeps true pace.
  source.careful=seg>=SEG_SET-1&&seg<=SEG_SET+2;
  if(seg>=SEG_SET)s.released=true;
  // Fully open, the fingers swing back and no longer reach under the middle of a bar on its flank: loosen only.
  if(target==='W'&&seg>=SEG_SET&&seg<=SEG_SET+1)source.slack=g.gap+SLACK;else delete source.slack;
  if(done){b.rights=(b.rights??0)+1;finishActive(s);}
}
/** A bar turned over has just been let go: it rests on, and slides off, the hand's lower finger. */
export const settingDown=(s:Sim):boolean=>s.phase==='build'&&s.active>=0&&s.released&&!!s.source?.turn;
/** Lowest corner of the tapered bar, relative to its centre, turned by `q`. */
export function barFoot(q:Quat):number {
  let low=0;for(const y of [1,-1])for(const x of [1,-1])for(const z of [1,-1]){
    const {L,W}=y>0?BAR_TOP:BAR;low=Math.min(low,qRot(q,[x*L/2,y*BAR.H/2,z*W/2])[1]);
  }
  return low;
}
/** Lowest point of the hand, open or closed, relative to its tool point. */
function handFoot(t:Vec,j:Vec,widest=GRIPPER_OPEN_HALF_GAP):number {
  let low=0;
  for(const gap of [widest,GRIPPER_CLOSED_HALF_GAP])
    low=Math.min(low,t[1]*fingertipDepth(gap)-Math.abs(j[1])*(gap+GRIPPER_FINGER_RADIUS)-GRIPPER_FINGER_RADIUS);
  for(const d of [.12,.18,.25,.33])low=Math.min(low,-t[1]*d-.05);
  return low;
}
/** Lowest the wrist centre may come beside a bar set on the floor: its housing is 8 cm thick. */
const WRIST_FLOOR=.1;
/** Drawing the finger out along a bar on its flank. */
const SLIDE_OUT:Pace={v:.06,w:.4,min:.7};
/** Extra opening of each finger that lets a bar go without the fingertips drawing back from under it. */
const SLACK=.004;
/** Slope of the finger that carries a bar being laid on its flank: from -.1 to 0 all is well, at -.12 the bar rolls over the fingertip. */
const FINGER_RISE=-.05;
/** `back` is the way the hand draws back once the bar is let go. */
type TurnPlan={tool:Vec;yaw:number;tilt:number;roll:number;back:Vec};
/** Hand pose that holds the bar over `spot` with the wanted face down, reachable and clear of the singularity. */
function turnPlan(s:Sim,spot:Vec,canonical:{p:Vec;q:Quat},refYaw:number,target:'H'|'W'):TurnPlan|undefined {
  const r=Math.hypot(spot[0]-ROBOT_BASE.x,spot[2]-ROBOT_BASE.z)||1,radial:Vec=[(spot[0]-ROBOT_BASE.x)/r,0,(spot[2]-ROBOT_BASE.z)/r];
  const lateral:Vec=[-radial[2],0,radial[0]],upv:Vec=[0,1,0];
  // Which end of the bar the hand holds.
  const held=Math.sign(-qRot(qConj(canonical.q),canonical.p)[0])||1;
  // Let go from any higher on its side, it would roll over.
  for(const raise of target==='W'?[0]:SET_RAISE)for(const lean of SET_LEAN[target]){
    let best:TurnPlan|undefined,score=-Infinity;
    for(const d of [radial,scale(radial,-1),lateral,scale(lateral,-1)])for(const w of target==='W'?[1,-1]:[1]){
      // Bar axes in the world: length along d; stamped face up (H) or on its side (W up or down).
      const X=d,flat=cross(scale(upv,w),X);
      // On its side the finger under it is all but level: the slanted flank rolls the bar on towards
      // the fingertip as it settles, and any steeper it would go right over.
      const Y0=target==='H'?upv:plus(scale(flat,Math.cos(FINGER_RISE)),scale(upv,Math.sin(FINGER_RISE))),Z0=cross(X,Y0);
      // Lean the hand down, and the bar in it, about the bar's length; or the held end up, about its width.
      const level=qRot(qMul(qFromAxes(X,Y0,Z0),qConj(canonical.q)),[0,-1,0]),sideways=target==='W',axis=sideways?flat:X;
      const a0=(sideways?cross(flat,X)[1]*held<0:cross(X,level)[1]>0)?-lean:lean;
      const spin=(v:Vec):Vec=>plus(plus(scale(v,Math.cos(a0)),scale(cross(axis,v),Math.sin(a0))),scale(axis,dot(axis,v)*(1-Math.cos(a0))));
      const Y=spin(Y0),barQ=qFromAxes(spin(X),Y,spin(Z0));
      const T=qMul(barQ,qConj(canonical.q)),t=qRot(T,[0,-1,0]),j=qRot(T,[1,0,0]);
      const a=toolAngles(t,j,refYaw);
      // The jaws are symmetric but the bar is not: keep the turn that leaves the wanted face down.
      let T2=toolQuat(a.yaw,a.tilt,a.roll);
      if(dot(qRot(qMul(T2,canonical.q),[0,1,0]),Y)<.9){a.roll+=Math.PI;T2=toolQuat(a.yaw,a.tilt,a.roll);}
      const centre=qRot(T2,canonical.p),barLow=SET_GAP-barFoot(barQ)-centre[1],handLow=HAND_GAP-handFoot(t,j,sideways?GRIPPER_CLOSED_HALF_GAP+SLACK:undefined);
      // Too flat for its far end to touch before the hand does.
      if(sideways&&barLow<handLow)continue;
      const height=raise+Math.max(barLow,handLow),back=sideways?scale(X,held):scale(t,-1);
      const tool:Vec=[spot[0]-centre[0],height,spot[2]-centre[2]];
      if(!canReachPose(tool,a.yaw,a.tilt,s.rig,WRIST_FLOOR)||!canReachPose(plus(tool,scale(back,SET_BACK)),a.yaw,a.tilt,s.rig,WRIST_FLOOR))continue;
      const bend=Math.abs(solveIK(tool,a.yaw,s.rig,a.tilt,undefined,a.roll).wrist);
      if(bend<MIN_BEND)continue;
      const sc=-Math.abs(bend-1.4);
      if(sc>score){score=sc;best={tool,...a,back};}
    }
    if(best)return best;
  }
  return undefined;
}
/** Clear, reachable floor near a bar for turning it over, best first: away from every bar and the tower. */
function dropSpots(s:Sim,b:Bar):Vec[] {
  const spots:{p:Vec;score:number}[]=[],others=s.bars.filter(x=>x!==b),from=Math.atan2(b.p[2]-ROBOT_BASE.z,b.p[0]-ROBOT_BASE.x);
  for(let r=.85;r<=1.6;r+=.15)for(let a=-2;a<=2;a+=.1){
    const p:Vec=[ROBOT_BASE.x+Math.cos(from+a)*r,0,ROBOT_BASE.z+Math.sin(from+a)*r];
    const clear=Math.min(...others.map(x=>Math.hypot(x.p[0]-p[0],x.p[2]-p[2])),Math.hypot(p[0]-s.tower.x,p[2]-s.tower.z)-.15);
    // Never over a supply cable: the bar would come to rest leaning on it.
    if(clear<.13||cableDistance(p[0],p[2])<BAR.L/2+.02||!canReach([p[0],.25,p[2]],s.rig))continue;
    // Generous room first, then the shortest carry.
    spots.push({p,score:(clear>=.22?1:0)+Math.min(clear,.4)-Math.hypot(p[0]-b.p[0],p[2]-b.p[2])*.3});
  }
  return spots.sort((x,y)=>y.score-x.score).slice(0,120).map(x=>x.p);
}
/** Bend of A5 a free move aims for: well clear of the forearm, and of the wrist singularity. */
const FREE_BEND=-1.25;
/**
 * Hand orientation for a move with nothing to touch: pointing out from the robot and tilted
 * down just enough that A5 bends about 70 degrees. Pointing the tool down at the top of a tall
 * tower, or back towards the base, folds the gripper back against the forearm.
 */
export function freePose(p:Vec,rig:RigProfile=RIG):{yaw:number;tilt:number} {
  const dx=p[0]-ROBOT_BASE.x,dz=p[2]-ROBOT_BASE.z,n=Math.hypot(dx,dz)||1,yaw=yawOf([dx/n,0,dz/n])-Math.PI/2;
  let best={yaw,tilt:0},error=Infinity;
  for(let tilt=0;tilt<=1.21;tilt+=.05){const e=Math.abs(solveIK(p,yaw,rig,tilt).wrist-FREE_BEND);if(e<error){error=e;best={yaw,tilt};}}
  return best;
}
/** One-fingertip stroke: long enough that the far end clears the cross layers for the pads. */
export const PUSH_STROKE=.05;
/** Indices of the extraction moves that measure the push and let the bar go. */
const SEG_PUSHED=7,SEG_DROP=15;
/** The pads need this much of the pushed end beyond its neighbours' recessed ends. */
const MIN_PROTRUSION=.024;
/** Pulled bars are let go once their inner end is this far clear of the tower face. */
const PULL_CLEAR=.15;
const TIP=fingertipDepth(GRIPPER_CLOSED_HALF_GAP);
/** How far below horizontal the pulling hand may point, squarest first: it reaches over from the robot side. */
const PULL_TILTS=[0,15,30,45,60].map(a=>Math.PI/2-a*Math.PI/180);
/**
 * Side push and opposite pull for an outer bar, all at its mid-height. Either hand may point down by
 * up to 60 degrees, turning about its jaw axis: the pushing fingertip stays on the same spot, and
 * the pads stay square on the bar's flanks.
 * `c` is the bar centre, `a` the push direction, `out` points away from the tower across the bar.
 * Each pose carries the horizontal tool direction.
 */
export function removalPoses(c:Vec,a:Vec,out:Vec,pushed=PUSH_STROKE,after?:{c:Vec;a:Vec},pullTilt=Math.PI/2,pushTilt=Math.PI/2) {
  // One closed finger meets the recessed end on the bar's centre line; the other stays outside the tower.
  // Whatever the hand's tilt, the fingertip meets the same spot: the tool point sits TIP behind it.
  const contactAlong=-(BAR_CONTACT.L/2+GRIPPER_FINGER_RADIUS+.003),lateral=FINGER_SPREAD+.004;
  const pushDir:Vec=[a[0]*Math.sin(pushTilt),-Math.cos(pushTilt),a[2]*Math.sin(pushTilt)];
  const side=(d:number):Vec=>plus(plus(along(c,a,d),scale(out,lateral)),scale(pushDir,-TIP));
  // The pads close on the end that now protrudes, between the cross layers above and below
  // and clear of the neighbours' recessed ends; the tool point sits half a bar behind them.
  // Once the pushed bar has come to rest, the pinch follows its real centre and heading.
  // Its length axis may droop a little where it sticks out: grip and pull along it, so the
  // inner end slides straight out instead of scraping down on the bar beneath.
  const c2=after?.c??c,a2=after?.a??a,h=Math.hypot(a2[0],a2[2])||1,back:Vec=[-a2[0]/h,0,-a2[2]/h],shift=after?0:pushed;
  const pad=shift+BAR.L/2-(TIP-BAR.H/2)-.002;
  const along3=(d:number):Vec=>after?plus(c2,scale(a2,d)):along(c2,a2,d);
  // The tool point sits half a bar height behind the pads, back up the (tilted) tool axis.
  const t:Vec=[back[0]*Math.sin(pullTilt),-Math.cos(pullTilt),back[2]*Math.sin(pullTilt)],hand=(d:number,off=0)=>plus(along3(d),scale(t,-(BAR.H/2+off)));
  return {
    away:{p:side(contactAlong-.08),t:a,tilt:pushTilt},contact:{p:side(contactAlong),t:a,tilt:pushTilt},pushed:{p:side(contactAlong+PUSH_STROKE),t:a,tilt:pushTilt},
    approach:{p:hand(pad,.06),t:back,tilt:pullTilt},pinch:{p:hand(pad),t:back,tilt:pullTilt},
    pulled:{p:hand(pad+TOWER_HALF+PULL_CLEAR+BAR.L/2-pushed),t:back,tilt:pullTilt},
  };
}
type HandPose={p:Vec;t:Vec;tilt:number};
/** The pushing hand is level where it can be; for low and far bars it comes down from above. */
const PUSH_TILTS=PULL_TILTS;
/** The tilt, from the pose's own down to vertical, that bends A5 least while the arm still reaches. */
function easiestTilt(pose:HandPose,rig:RigProfile):number {
  const yaw=toolYawFacing(pose.t);let best=pose.tilt,bend=Infinity;
  for(let tilt=pose.tilt;tilt>=0;tilt-=Math.PI/24){
    if(!canReachPose(pose.p,yaw,tilt,rig))continue;
    const w=Math.abs(solveIK(pose.p,yaw,rig,tilt).wrist);if(w<bend-1e-6){bend=w;best=tilt;}
  }
  return best;
}
function removalFrame(s:Sim,b:Bar,side:number,pushed=PUSH_STROKE,rest?:{p:Vec;yaw:number;L:Vec},pullTilt=Math.PI/2,pushTilt=Math.PI/2) {
  const yaw=lengthYaw(b),a=barAxis(yaw).map(v=>v*side) as Vec,perp:Vec=[-a[2],0,a[0]];
  // Point `out` at the free lane beside the bar.
  const slots=slotAxis(b.layer,s.tower),free=freeSide(s,b)||1;
  const out:Vec=dot(perp,scale(slots,free))>=0?perp:scale(perp,-1);
  // The hand crosses from the push side to the pull side over the top of the tower.
  const roofY=Math.max(...s.bars.filter(x=>x.inTower&&x!==s.bars[s.active]).map(x=>x.p[1]+BAR.H/2))+.08;
  let after:{c:Vec;a:Vec}|undefined;
  if(rest){const d=rest.L,k=d[0]*a[0]+d[2]*a[2]>=0?1:-1;after={c:[...rest.p],a:scale(d,k)};}
  const poses=removalPoses([...b.p],a,out,pushed,after,pullTilt,pushTilt),high=(pose:HandPose):HandPose=>({...pose,p:[pose.p[0],roofY,pose.p[2]]});
  // Above the tower the pulling hand is free to tilt: take the easiest bend for the wrist there.
  const top=high(poses.approach);
  return {a,roofY,poses,awayHigh:high(poses.away),approachHigh:{...top,tilt:easiestTilt(top,s.rig)},over:clampHeight([b.p[0],roofY+.1,b.p[2]],s.rig,roofY+.1)};
}
/** The two legs of an extraction, each clear of the tower: the push, and the pull on the far side. */
function extractionLegs(s:Sim,b:Bar,side:number,pullTilt:number,pushTilt=Math.PI/2):[HandPose[],HandPose[]] {
  const {poses,awayHigh,approachHigh}=removalFrame(s,b,side,PUSH_STROKE,undefined,pullTilt,pushTilt);
  return [[awayHigh,poses.away,poses.contact,poses.pushed],[approachHigh,poses.approach,poses.pinch,poses.pulled]];
}
/** Walk a leg and check every hand pose on it is reachable with the arm outside the standing tower. */
function* clearLeg(s:Sim,leg:HandPose[],roof:number):Generator<void,boolean,void> {
  for(let i=0;i<leg.length-1;i++){
    const a=leg[i]!,b=leg[i+1]!,steps=Math.max(1,Math.ceil(Math.hypot(...minus(b.p,a.p))/.04)),yaw=toolYawFacing(a.t);
    for(let n=0;n<=steps;n++){
      if(n%4===0)yield;
      const p=plus(scale(a.p,1-n/steps),scale(b.p,n/steps)),tilt=mix(a.tilt,b.tilt,n/steps);
      if(!canReachPose(p,yaw,tilt,s.rig)||armInTower(s.tower,roof,solveIK(p,yaw,s.rig,tilt),s.rig)>0)return false;
    }
  }
  return true;
}
/** After this many fruitless checks the robot takes the least risky move, or unstacks what stands. */
const PATIENCE=3;
export type RemovalScore={index:number;stable:boolean;motion:number};
/**
 * Choose the next extraction a little at a time: the route checks and Rapier probes are
 * a generator the robot advances within a per-frame budget, so choosing never stalls a frame.
 * `only` leaves it no choice of bar, and no doubts: a misjudged move, for filming (`scripts/bake-tour-moments.ts`).
 */
export function* planRemoval(s:Sim,only?:number):Generator<void,void,void> {
  // Deconstruction: push a bar's end from the side with one fingertip, cross over the
  // tower, grip the end that now protrudes, pull it straight out and let it fall.
  const tower=s.bars.filter(b=>b.inTower);
  // A person's choice is not a strict ranking: jitter it so any reasonable bar can come next.
  yield;
  const roof=Math.max(0,...tower.map(b=>b.p[1]+BAR.H/2)),routes:{index:number;side:number;tilt:number;pushTilt:number}[]=[];
  // Alternate between the tower's two axes more often than not: bars of the other axis than the
  // last one pulled move up the order.
  const lastAxis=s.lastLayer===undefined?-1:s.lastLayer%2,sameAxis=(i:number)=>(s.bars[i]?.layer??0)%2===lastAxis?AXIS_PENALTY:0;
  // The proper bars first; if the arm can take none of them, any bar below the top row.
  for(const worn of [false,true]){
    const ranked=only!==undefined?[only]:strategicCandidates(s,worn);
    yield;
    const pool=ranked.map((index,rank)=>({index,key:rank+s.random()*CHOICE_SPREAD+sameAxis(index)})).sort((a,b)=>a.key-b.key).map(item=>item.index);
    for(const i of pool){
      const b=s.bars[i];if(!b)continue;
      // Either end may be pushed; try them in random order, and the squarest pull that works.
      route:for(const side of s.random()<.5?[1,-1]:[-1,1]){
        let pushTilt:number|undefined;
        for(const tilt of PUSH_TILTS)if(yield* clearLeg(s,extractionLegs(s,b,side,Math.PI/2,tilt)[0],roof)){pushTilt=tilt;break;}
        if(pushTilt===undefined)continue;
        for(const tilt of PULL_TILTS)if(yield* clearLeg(s,extractionLegs(s,b,side,tilt)[1],roof)){routes.push({index:i,side,tilt,pushTilt});break route;}
      }
      if(routes.length>=6)break;
    }
    if(routes.length||only!==undefined)break;
  }
  if(!routes.length){if(only===undefined&&s.blocked>=PATIENCE){s.phase='rest';s.phaseT=0;}return;}
  const eligible=routes.map(route=>route.index);
  let i:number|undefined;
  const probe=s.physics?.probe;
  if(only!==undefined)i=routes[0]?.index;
  else if(probe){
    const scores:RemovalScore[]=[];
    for(const route of routes.slice(0,PROBES)){
      const run=probe(s,route.index,route.side);let step=run.next();
      while(!step.done){yield;step=run.next();}
      if(step.value)scores.push(step.value);
    }
    s.removalScores=scores;
    // Among the moves the probe calls safe, prefer gentler ones but leave room for chance.
    const stable=scores.filter(score=>score.stable),weights=stable.map(score=>1/(score.motion+.01));
    let pick=s.random()*weights.reduce((sum,w)=>sum+w,0);
    i=stable.find((_,n)=>(pick-=weights[n]??0)<=0)?.index??stable[0]?.index;
  }else i=s.physics?.chooseRemoval?s.physics.chooseRemoval(s,eligible,routes):eligible[0];
  // Nothing passes the stability probe any more: make the gentlest move and let physics decide.
  if(i===undefined&&s.blocked>=PATIENCE)i=s.removalScores?.slice().sort((a,b)=>a.motion-b.motion)[0]?.index??eligible[0];
  if(i===undefined)return;
  const b=s.bars[i];if(!b)return;
  s.active=i;s.phaseT=0;s.removalHistory.push(i);rememberSource(s,b);s.blocked=0;
  const route=routes.find(item=>item.index===i);
  s.mode='push';s.side=route?.side??1;s.pullTilt=route?.tilt??Math.PI/2;s.pushTilt=route?.pushTilt??Math.PI/2;s.lastLayer=b.layer;
}
/** Ranks a bar loses for lying along the same axis as the last one pulled. */
const AXIS_PENALTY=5;
/** How many ranks a candidate may jump in the jittered order. */
const CHOICE_SPREAD=12;
/** Physics probes per decision. */
const PROBES=3;
const now=()=>globalThis.performance?.now()??Date.now();
function stepRemove(s:Sim) {
  if(s.active<0){
    if(!s.planner){if(s.phaseT<s.nextRemovalCheck)return;s.planner=planRemoval(s);}
    const until=now()+s.planBudget;let done=false;
    for(;;){if(s.planner.next().done){done=true;break;}if(now()>=until)break;}
    if(!done)return;
    delete s.planner;
    // Retry soon after normal contact settling instead of leaving the arm parked
    // at the construction handoff when a candidate is temporarily unavailable.
    if(s.active<0){s.nextRemovalCheck=s.phaseT+2;s.blocked++;}
    else s.nextRemovalCheck=0;
  }
  const b=s.bars[s.active],source=s.source;if(!b||!source)return;
  // Plan from the bar as it stood when chosen: once let go it has no layer or slot.
  const frame=(pushed?:number)=>removalFrame(s,{...b,p:source.p,layer:source.layer??b.layer,slot:source.slot??b.slot,...(source.q?{q:source.q}:{})},s.side,pushed,source.after,s.pullTilt,s.pushTilt);
  // Once the finger is back, measure how far the bar really moved: contacts spring back a little.
  if((source.stage??0)>=SEG_PUSHED&&source.pushed===undefined){
    const d=frame().a;source.pushed=(b.p[0]-source.p[0])*d[0]+(b.p[2]-source.p[2])*d[2];
    source.after={p:[...b.p],yaw:lengthYaw(b),L:barAxes(b).L};
    if(source.pushed<MIN_PROTRUSION){
      // Too little sticks out to grip without touching a neighbour: retreat and choose again.
      s.phaseT=0;s.carry=false;s.closed=false;s.pushing=false;delete s.source;s.active=-1;s.nextRemovalCheck=0;return;
    }
  }
  const {a,poses,awayHigh,approachHigh,over}=frame(source.pushed);
  const f=(pose:HandPose,pace:Pace,flags:{carry?:boolean;closed?:boolean;pushing?:boolean}={}):Key=>({p:pose.p,yaw:toolYawFacing(pose.t),tilt:pose.tilt,pace,...flags});
  // Swinging between sides, the hand points out and down, away from the arm: turning it through
  // the robot side would fold the gripper back onto the forearm.
  const via=clampHeight([(source.entry[0]+awayHigh.p[0])/2,0,(source.entry[2]+awayHigh.p[2])/2],s.rig,Math.max(source.entry[1],awayHigh.p[1]));
  const closed={closed:true},pushing={closed:true,pushing:true},held={carry:true,closed:true};
  const {seg,done:finished}=animate(s,chainYaws([
    {p:source.entry,yaw:source.entryYaw,tilt:source.entryTilt,roll:source.entryRoll,pace:TRAVEL},
    {p:via,...freePose(via,s.rig),pace:TRAVEL,ptp:true},
    f(awayHigh,TRAVEL,closed),
    f(poses.away,APPROACH,pushing),          // the closed hand comes level with the bar end
    f(poses.contact,CAREFUL,pushing),
    f(poses.pushed,PUSH,pushing),            // one fingertip slides the bar out the far side
    f(poses.contact,APPROACH,closed),
    f(poses.away,APPROACH),                  // SEG_PUSHED: measure how far it really moved
    f(awayHigh,APPROACH),
    {p:over,...freePose(over,s.rig),pace:TRAVEL},
    f(approachHigh,TRAVEL),
    f(poses.approach,APPROACH),
    f(poses.pinch,CAREFUL,closed),           // jaws close on the protruding end
    f(poses.pinch,DWELL,held),
    f(poses.pulled,PULL,held),
    f(poses.pulled,DWELL),                   // SEG_DROP: let go
    f(approachHigh,APPROACH),                // back up over the roof, clear of the standing tower
  ]),s.phaseT,source.times??=[]);
  source.stage=seg;
  if(s.carry&&!source.rel&&Math.abs(padAlong(s,b))>BAR.L/2-GRIPPER_FINGER_HALF_WIDTH){
    // The pushed bar sprang back: the pads would close beside its end, not on it.
    // Leave it in the tower and choose again from the current hand pose.
    s.phaseT=0;s.carry=false;s.closed=false;s.pushing=false;delete s.source;s.active=-1;s.nextRemovalCheck=0;return;
  }
  if(s.carry)hold(s,b);
  if(seg>=SEG_DROP&&!s.released){
    // Let go: the bar is out of the tower and drops to the floor under gravity. The pads
    // free the held end a moment late, so the far end noses down and it carries a little
    // of the pull; no two drops are alike.
    s.released=true;b.inTower=false;b.layer=-1;b.slot=-1;
    const held=Math.sign(source.along??1),d=barAxis(b.yaw),free:Vec=[-d[0]*held,0,-d[2]*held];
    const pitch=1.5+s.random()*2.5,roll=(s.random()-.5)*2,drift=.08+s.random()*.15;
    s.releaseKick={index:s.active,v:[a[0]*drift,-.05,a[2]*drift],
      // up x free tips the free end down; a little roll about the length adds a twist.
      w:[-free[2]*pitch+d[0]*roll,0,free[0]*pitch+d[2]*roll]};
  }
  if(finished){
    s.phaseT=0;s.carry=false;s.closed=false;s.pushing=false;delete s.source;s.active=-1;s.nextRemovalCheck=0;
  }
}
function placementToolY(s:Sim,p:Placement,exclude?:Bar):number {
  const support=p.layer===0?0:Math.max(0,...s.bars.filter(item=>item!==exclude&&item.inTower&&item.layer===p.layer-1).map(item=>item.p[1]+BAR.H/2));
  // Match the nearly full-height physical contact hull to avoid a visible drop
  // after every release, which accumulated into a leaning construction tower.
  return support+BAR.H*.99+.0008;
}
export function chooseNextTower(s:Sim):{x:number;z:number} {
  // Anywhere round the robot at the working radius: take the spot with the fewest bars about.
  const candidates=Array.from({length:16},(_,i)=>({x:ROBOT_BASE.x+Math.cos(i*Math.PI/8)*TOWER_RADIUS,z:ROBOT_BASE.z+Math.sin(i*Math.PI/8)*TOWER_RADIUS}))
    // Never on the robot's supply cables, which leave its back for the wall.
    .filter(p=>p.z<0||Math.abs(p.x)>.3);
  return candidates.filter(p=>Math.hypot(p.x-s.tower.x,p.z-s.tower.z)>.3)
    .sort((a,b)=>clearance(b,s)-clearance(a,s))[0]??{...TOWER};
}
function clearance(p:{x:number;z:number},s:Sim){return Math.min(...s.bars.map(b=>Math.hypot(p.x-b.p[0],p.z-b.p[2])));}
export function restartFromPile(s:Sim) {
  s.tower=chooseNextTower(s);s.layers=Math.min(reachableLayers(s.tower,s.rig),Math.floor(s.bars.length/3));s.generation++;
  for(const b of s.bars){b.inTower=false;b.layer=-1;b.slot=-1;}
  // Rebuild Rapier from the recorded fallen poses; no bar is respawned or moved.
  s.physics?.reset();
  s.phase='build';s.phaseT=0;s.placed=0;s.active=-1;s.moves=0;s.carry=false;s.closed=false;delete s.source;delete s.planner;s.pushing=false;s.blocked=0;s.nextRemovalCheck=0;
  s.plan=Array.from({length:s.bars.length},(_,i)=>placement(i,s.tower));
}
/**
 * Advance the scene by `dtRaw` seconds of real time. `speed` speeds up only the robot's own
 * clock (its moves and its waits); gravity, falls and contacts always run in real time.
 */
/** The deconstruction continues while at least this many bars still stand in the tower. */
export const MIN_STANDING=9;
/**
 * After a fall, keep in the tower only bars still square on their slot and carried by the
 * layers below; every other bar becomes part of the pile. Returns how many still stand.
 */
export function retireFallenBars(s:Sim):number {
  const lift=BAR.H*.99+.0008,keep=new Set<Bar>();
  for(let layer=0;layer<s.layers;layer++){
    let any=false;
    for(const b of s.bars){
      if(!b.inTower||b.layer!==layer)continue;
      const p=placement(layer*3+b.slot,s.tower),{H,L}=barAxes(b),d=barAxis(p.yaw);
      const square=Math.hypot(b.p[0]-p.x,b.p[2]-p.z)<.035&&Math.abs(b.p[1]-(layer*lift+BAR.H/2))<.025
        &&Math.abs(H[1])>.97&&Math.abs(L[0]*d[0]+L[2]*d[2])>.97;
      const carried=layer===0||[...keep].some(x=>x.layer===layer-1);
      if(square&&carried){keep.add(b);any=true;}
    }
    if(!any)break;
  }
  for(const b of s.bars)if(b.inTower&&!keep.has(b)){b.inTower=false;b.layer=-1;b.slot=-1;}
  return keep.size;
}
export function stepSim(s:Sim,dtRaw:number,speed=1) {
  const dt=Math.max(0,Math.min(dtRaw,.05));if(!dt)return;
  // Work on the stack runs at true pace whatever the playback speed: fingertip pushes, and in
  // construction everything from letting a bar go on the tower to backing off after pushing it
  // home. Faster, the stack gets no real time to settle between bars and slowly walks off its slots.
  const atTower=s.pushing||s.source?.careful||s.phase==='build'&&s.active>=0&&s.released&&!s.source?.turn;
  const robotDt=dt*(atTower?1:speed);s.t+=dt;s.phaseT+=robotDt;
  if(s.phase==='settle'){
    if(s.phaseT>2&&(s.physics?.settled()??true)){s.phase='build';s.phaseT=0;}
  }else if(s.phase==='build')stepBuild(s);else if(s.phase==='remove'){
    // Let released contacts settle before inspecting the next support, but don't leave a
    // perpetually jittering tower frozen in a blank deconstruction phase.
    if(s.active>=0||s.phaseT>1.5&&((s.physics?.settled()??true)||s.phaseT>REMOVE_SETTLE_TIMEOUT))stepRemove(s);
  }
  const target=s.carry?s.gripGap??GRIPPER_CLOSED_HALF_GAP:s.closed?GRIPPER_CLOSED_HALF_GAP:s.source?.slack??GRIPPER_OPEN_HALF_GAP,travel=GRIPPER_JAW_SPEED*robotDt;
  s.jaw=Math.abs(target-s.jaw)<=travel?target:s.jaw+Math.sign(target-s.jaw)*travel;
  const fallen=s.physics?.step(s,dt);
  if(fallen&&(s.phase==='remove'||s.phase==='build')&&s.placed>=6){if(s.phase==='build')s.fallFromBuild=true;s.phase='collapse';s.phaseT=0;s.carry=false;s.closed=false;s.active=-1;delete s.source;delete s.planner;s.pushing=false;s.blocked=0;s.nextRemovalCheck=0;}
  if(s.phase==='collapse'&&s.phaseT>4&&(s.physics?.settled()??true)){
    // A partial fall is part of the game: whatever still stands in place stays the tower, and
    // the Jenga carries on until next to nothing is left. Only then is a new tower started.
    const standing=s.fallFromBuild?0:retireFallenBars(s);
    s.phaseT=0;s.phase=standing>=MIN_STANDING?'remove':'rest';delete s.fallFromBuild;
  }
  else if(s.phase==='rest'&&s.phaseT>2)restartFromPile(s);
}
/** Convert the GLB's live Y-up pivots into the solver's -Z-forward frame through ROBOT_MODEL_YAW. */
export function rigProfileFromBones(bones:RigBonePositions):RigProfile {
  const c=Math.cos(ROBOT_MODEL_YAW),sn=Math.sin(ROBOT_MODEL_YAW);
  const toSolver=([x,y,z]:Vec):Vec=>{const dx=x-bones.track[0],dz=z-bones.track[2];return [dx*c+dz*sn,y-bones.track[1],-dx*sn+dz*c];};
  const wrist=toSolver(bones.a5),tool=toSolver(bones.tool);
  // A2 and A3 pivots can sit anywhere along their lateral pitch axes; only the
  // wrist line fixes the arm's lateral offset from A1.
  const onArmPlane=([,y,z]:Vec):Vec=>[wrist[0],y,z];
  const yaw=toSolver(bones.a1),shoulder=onArmPlane(toSolver(bones.a2)),elbow=onArmPlane(toSolver(bones.a3));
  const distance=(a:Vec,b:Vec)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const linkLengths={
    a1ToA2:distance(yaw,shoulder),
    a2ToA3:distance(shoulder,elbow),
    a3ToA5:distance(elbow,wrist),
    a5ToTool:distance(wrist,tool),
  };
  if(Object.values(linkLengths).some(length=>!Number.isFinite(length)||length<=0))throw new Error('KUKA GLB has a zero-length or invalid rig link');
  return {yaw,shoulder,elbow,wrist,roll:tool,toolDrop:linkLengths.a5ToTool,toolRest:Math.atan2(tool[1]-wrist[1],-(tool[2]-wrist[2])),linkLengths};
}
/** Default profile mirrors the KR 16 R2010 GLB pivots (and scaled gripper) until its live nodes load. */
export const RIG=rigProfileFromBones({
  track:[0,0,0],a1:[0,.2845,0],a2:[-.1048,.52,.16],a3:[-.1251,1.5,.16],a5:[0,1.65,1.02],
  tool:[0,1.65,1.02+.1529+.1625*GRIPPER_SCALE+GRIPPER_TOOL_OFFSET],
});
function rigDimensions(rig:RigProfile) {
  const S_F=-(rig.shoulder[2]-rig.yaw[2]),S_Y=rig.shoulder[1];
  const E_F=-(rig.elbow[2]-rig.shoulder[2]),E_Y=rig.elbow[1]-rig.shoulder[1];
  const W_F=-(rig.wrist[2]-rig.elbow[2]),W_Y=rig.wrist[1]-rig.elbow[1];
  return {
    S_F,S_Y,L1:rig.linkLengths.a2ToA3,L2:rig.linkLengths.a3ToA5,
    A0:Math.atan2(E_Y,E_F),F0:Math.atan2(W_Y,W_F),LAT:rig.shoulder[0]-rig.yaw[0],
  };
}

const rx=(v:Vec,a:number):Vec=>[v[0],v[1]*Math.cos(a)-v[2]*Math.sin(a),v[1]*Math.sin(a)+v[2]*Math.cos(a)];
const ry=(v:Vec,a:number):Vec=>[v[0]*Math.cos(a)+v[2]*Math.sin(a),v[1],-v[0]*Math.sin(a)+v[2]*Math.cos(a)];
const rz=(v:Vec,a:number):Vec=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a),v[2]];
/**
 * Tool axis `t` and jaw axis `j` for a tool yaw and tilt. The jaws always open horizontally
 * along barAxis(toolYaw); tilt swings the tool from straight down (0) to horizontal (pi/2).
 */
export function toolAxes(toolYaw:number,tilt=0,roll=0):{t:Vec;j:Vec} {
  const j0=barAxis(toolYaw),h=barAxis(toolYaw+Math.PI/2);
  const t:Vec=[h[0]*Math.sin(tilt),-Math.cos(tilt),h[2]*Math.sin(tilt)];
  if(!roll)return {t,j:j0};
  // Roll turns the jaws about the tool axis, away from horizontal.
  const k=cross(t,j0),c=Math.cos(roll),sn=Math.sin(roll);
  return {t,j:[j0[0]*c+k[0]*sn,j0[1]*c+k[1]*sn,j0[2]*c+k[2]*sn]};
}
/** The hand's frame as a rotation: x along the jaws, y back up the tool axis. */
export function toolQuat(toolYaw:number,tilt=0,roll=0):Quat {
  const {t,j}=toolAxes(toolYaw,tilt,roll),y=scale(t,-1);return qFromAxes(j,y,cross(j,y));
}
/**
 * Yaw, tilt and roll that point the tool along `t` with its jaws along `j` (either way round:
 * the jaws are symmetric). Of the equivalent solutions, the one turning least from `refYaw`.
 */
export function toolAngles(t:Vec,j:Vec,refYaw=0):{yaw:number;tilt:number;roll:number} {
  const n=Math.hypot(t[0],t[2]),tilt=Math.acos(Math.max(-1,Math.min(1,-t[1])));
  const options=n<1e-6?[{yaw:yawOf(j),tilt:0}]:[{yaw:yawOf([t[0]/n,0,t[2]/n])-Math.PI/2,tilt},{yaw:yawOf([t[0]/n,0,t[2]/n])+Math.PI/2,tilt:-tilt}];
  return leastTurn(options,j,refYaw,true);
}
/**
 * The same, for this very frame: jaw one stays jaw one. A held bar is fixed to the hand, so
 * swapping the jaws, harmless for an empty hand, would flip the bar half a turn in one frame.
 */
export function exactToolAngles(t:Vec,j:Vec,refYaw=0):{yaw:number;tilt:number;roll:number} {
  const n=Math.hypot(t[0],t[2]),tilt=Math.acos(Math.max(-1,Math.min(1,-t[1])));
  const facing=n<1e-6?0:yawOf([t[0]/n,0,t[2]/n]);
  return leastTurn(n<1e-6?[{yaw:yawOf(j),tilt:0}]:[{yaw:facing-Math.PI/2,tilt},{yaw:facing+Math.PI/2,tilt:-tilt}],j,refYaw,false);
}
function leastTurn(options:{yaw:number;tilt:number}[],j:Vec,refYaw:number,swapJaws:boolean) {
  let best={yaw:0,tilt:0,roll:0},cost=Infinity;
  for(const o of options){
    const {t:tt,j:j0}=toolAxes(o.yaw,o.tilt);
    let roll=Math.atan2(dot(cross(tt,j0),j),dot(j0,j));
    if(swapJaws&&Math.abs(roll)>Math.PI/2)roll-=Math.sign(roll)*Math.PI;
    const yaw=nearestAngle(o.yaw,refYaw),c=Math.abs(yaw-refYaw)+2*Math.abs(roll);
    if(c<cost){cost=c;best={yaw,tilt:o.tilt,roll};}
  }
  return best;
}
/** A5, the KR 16's spherical wrist centre, behind the tool point along the tool axis. */
export function wristCentre(P:Vec,toolYaw:number,tilt:number,rig:RigProfile=RIG):Vec {
  const {t}=toolAxes(toolYaw,tilt);
  return [(P[0]-ROBOT_BASE.x)/ROBOT_SCALE-t[0]*rig.toolDrop,(P[1]-ROBOT_BASE.y)/ROBOT_SCALE-t[1]*rig.toolDrop,(P[2]-ROBOT_BASE.z)/ROBOT_SCALE-t[2]*rig.toolDrop];
}

/**
 * Six-axis IK, rotation deltas from the rest pose. A1-A3 place the wrist centre; the
 * spherical wrist (A4 forearm roll, A5 bend, A6 flange roll) orients the tool. At rest the
 * forearm and flange point forward (-Z in the solver frame) and the jaws open along +Y.
 */
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export type WristPose={forearm:number;wrist:number;roll:number};
export function solveIK(P: [number, number, number], toolYaw: number,rig:RigProfile=RIG,tilt=0,prev?:WristPose,roll=0) {
  const {S_F,S_Y,L1,L2,A0,F0,LAT}=rigDimensions(rig);
  const W=wristCentre(P,toolYaw,tilt,rig),{t,j}=toolAxes(toolYaw,tilt,roll);
  const dx = W[0]-rig.yaw[0], dz = W[2]-rig.yaw[2];
  const R = Math.max(Math.hypot(dx, dz), Math.abs(LAT) + 1e-3);
  const fwd = Math.sqrt(R * R - LAT * LAT);
  const yaw = Math.atan2(dx, dz) - Math.atan2(LAT, -fwd);
  const r = fwd - S_F;
  const h = W[1] - S_Y;
  const D = Math.min(Math.max(Math.hypot(r, h), Math.abs(L2 - L1) + 1e-3), L1 + L2 - 1e-3);
  const a = Math.atan2(h, r) + Math.acos((L1 ** 2 + D ** 2 - L2 ** 2) / (2 * L1 * D));
  const b = -(Math.PI - Math.acos((L1 ** 2 + L2 ** 2 - D ** 2) / (2 * L1 * L2)));
  const shoulder = a - A0;
  const elbow = b + A0 - F0;
  // Tool and jaw axes seen from the forearm frame (undo A1, then the A2+A3 pitch).
  const pitch=shoulder+elbow,local=(v:Vec)=>rx(ry(v,-yaw),-pitch);
  const tl=local(t),jl=local(j);
  // tl = Rf(A4) Rx(A5) f with f = (0,0,-1) and Rf a roll about f: (s5 sin A4, s5 cos A4, -c5).
  const c5=Math.max(-1,Math.min(1,-tl[2])),s5=Math.sqrt(1-c5*c5);
  // A6 turns the rest jaw axis (0,1,0) onto the wanted one: Rf(A6)(0,1,0) = (sin A6, cos A6, 0).
  const solution=(forearm:number,wrist:number):WristPose=>{const jw=rx(rz(jl,forearm),-wrist);return {forearm,wrist,roll:Math.atan2(jw[0],jw[1])};};
  // Two mirror wrist solutions. Without history keep A5 bent down (A4 = 0 for a downward
  // tool); with the previous pose, stay on its branch so passing the wrist singularity
  // (tool along the forearm) never spins A4 and A6 half a turn.
  const down=solution(s5>1e-6?Math.atan2(-tl[0],-tl[1]):0,-Math.acos(c5));
  let pick=down;
  if(prev){
    const up=solution(down.forearm+Math.PI,-down.wrist);
    const cost=(w:WristPose)=>Math.abs(wrap(w.forearm-prev.forearm))+Math.abs(w.wrist-prev.wrist)+Math.abs(wrap(w.roll-prev.roll));
    if(cost(up)<cost(down))pick=up;
    // Keep the angles continuous with the previous ones rather than wrapped.
    pick={forearm:prev.forearm+wrap(pick.forearm-prev.forearm),wrist:pick.wrist,roll:prev.roll+wrap(pick.roll-prev.roll)};
  }
  return { yaw, shoulder, elbow, ...pick };
}

export type Joints={yaw:number;shoulder:number;elbow:number}&WristPose;
/**
 * Forward kinematics, the inverse of `solveIK`: tool point, tool axis and jaw axis for six
 * joint angles, in the same frame and rest pose.
 */
export function forwardKinematics(q:Joints,rig:RigProfile=RIG):{p:Vec;t:Vec;j:Vec} {
  const shoulder=plus(rig.yaw,ry(minus(rig.shoulder,rig.yaw),q.yaw));
  const elbow=plus(shoulder,ry(rx(minus(rig.elbow,rig.shoulder),q.shoulder),q.yaw));
  const wrist=plus(elbow,ry(rx(minus(rig.wrist,rig.elbow),q.shoulder+q.elbow),q.yaw));
  const pitch=q.shoulder+q.elbow,world=(v:Vec)=>ry(rx(v,pitch),q.yaw);
  const tl=rz(rx([0,0,-1],q.wrist),-q.forearm),jl=rz(rx([Math.sin(q.roll),Math.cos(q.roll),0],q.wrist),-q.forearm);
  const t=world(tl),j=world(jl);
  const p:Vec=[ROBOT_BASE.x+(wrist[0]+t[0]*rig.toolDrop)*ROBOT_SCALE,ROBOT_BASE.y+(wrist[1]+t[1]*rig.toolDrop)*ROBOT_SCALE,ROBOT_BASE.z+(wrist[2]+t[2]*rig.toolDrop)*ROBOT_SCALE];
  return {p,t,j};
}
/** Reach margins: stay short of full stretch, out of the base column, and inside the A5 range. */
const REACH_MARGIN=.04, MIN_REACH_RADIUS=.7, WRIST_LIMIT=2.18;
export function canReachPose(p:Vec,toolYaw:number,tilt:number,rig:RigProfile=RIG,wristFloor=.15):boolean {
  if(p[1]<0)return false;
  const {S_F,S_Y,L1,L2}=rigDimensions(rig),W=wristCentre(p,toolYaw,tilt,rig);
  const radius=Math.hypot(W[0]-rig.yaw[0],W[2]-rig.yaw[2]);
  if(radius<MIN_REACH_RADIUS||W[1]<wristFloor)return false;
  const d=Math.hypot(radius-S_F,W[1]-S_Y);
  if(d>L1+L2-REACH_MARGIN||d<Math.abs(L1-L2)+.3)return false;
  return Math.abs(solveIK(p,toolYaw,rig,tilt).wrist)<=WRIST_LIMIT;
}
export function canReach(p:Vec,rig:RigProfile=RIG):boolean { return canReachPose(p,0,0,rig); }

/** Highest downward tool point the articulated model reaches above (x, z), or -1. */
export function maxToolHeight(x:number,z:number,rig:RigProfile=RIG):number {
  let lo=.02,hi=3;
  if(!canReach([x,lo,z],rig))return -1;
  for(let i=0;i<24;i++){const mid=(lo+hi)/2;if(canReach([x,mid,z],rig))lo=mid;else hi=mid;}
  return lo;
}
/** Headroom above a placement the wrist needs to descend vertically without straining the reach limit. */
export const REACH_CLEARANCE=.07;
/** Tallest tower built, even where the arm could place more: pulling near the top needs headroom. */
export const LAYER_CAP=32;
export function reachableLayers(tower=TOWER,rig:RigProfile=RIG):number {
  let count=0;
  for(let layer=0;layer<LAYER_CAP;layer++){
    const y=(layer+1)*BAR.H+REACH_CLEARANCE;
    // The set-down and push-home hand poses sit up to ~0.18 m along the bar from the slot.
    const reach=(p:Placement)=>[0,.18,-.18].every(o=>{const d=barAxis(p.yaw);return canReach([p.x+d[0]*o,y,p.z+d[2]*o],rig);});
    if([0,1,2].some(slot=>!reach(placement(layer*3+slot,tower))))break;
    count++;
  }
  return count;
}
export const LAYERS=reachableLayers();
export const MAX_BARS=LAYERS*3;
