import RAPIER from '@dimforge/rapier3d-compat';
import { BAR, BAR_CONTACT, BAR_FRICTION, BAR_MASS, BAR_RESTITUTION, BAR_TOP, CONCRETE_FRICTION, CONCRETE_RESTITUTION, PUSH_STROKE, SLIDE_FRICTION, ROBOT_SCALE, linkPose, placement, settingDown, solveIK, type Dynamics, type Link, type Quat, type Sim, type Vec } from './growth-sim';
const PROBE_ITERATIONS=24;
/** Rubber sheath against gold. */
const CABLE_FRICTION=.7;
/** Contacts are predicted this far ahead (m), so a bar landing at 5 m/s is stopped at the slab, not inside it. */
const SOFT_CCD=.03;
/** Bar speed (m/s) above which the world steps at 1/240 s. */
const FAST_BAR=.6;
/** ...and above which it steps at 1/480 s: 6 kg about to land on another bar. */
const IMPACT_BAR=1.8;
/** A tower bar slower than this (m/s) is steadied; faster, it is falling. */
const STEADY_SPEED=.25;
const TOWER_DAMPING={linear:.85,angular:1.2},FREE_DAMPING={linear:.02,angular:.3};
import { robotContacts } from './robot-kinematics';
import { CABLE_LINKS } from './supply-cables';
import shape from './robot-shape.json';
/**
 * Collision groups (membership << 16 | filter). Bars standing in the tower meet only bars and
 * the floor: the robot moves its arm and any held bar along a scripted path, as if with
 * infinite force, so letting either touch the stack would squash it into the slab. The one
 * contact allowed is a fingertip push on the bar being worked. Once a bar comes loose or falls, the
 * whole machine is solid to it (`BASE`, `ARM`: its true outline, `scripts/bake-robot-shape.ts`).
 */
const LOOSE=0x0001,SELECTED=0x0002,ROBOT=0x0004,TOWER=0x0008,BASE=0x0010,ARM=0x0020;
/** Enamelled castings: gold slides off them, with a dull knock. */
const ROBOT_FRICTION=.3,ROBOT_RESTITUTION=.1;
/** Below this height (m) loose bars are the hand's to pick from: only its fingers may touch them there. */
const PILE=.25;
/** A tower bar this far (m) off its slot is on its way down, however slowly the tower leans. */
const OFF_SLOT=.022;
/** Deepest overlap (m) that is simply pushed apart when a bar first meets the machine. */
const GRAZE=.008;
const LINKS:Link[]=['Base','A1','A2','A3','A4','A5','A6'];
const group=(member:number,filter:number)=>(member<<16)|filter;
/** Corners of the real tapered bar, scaled like the stacking cuboid. */
const TAPER=new Float32Array([1,-1].flatMap(y=>[1,-1].flatMap(x=>[1,-1].flatMap(z=>{
  const L=y>0?BAR_TOP.L*BAR_CONTACT.L/BAR.L:BAR_CONTACT.L,W=y>0?BAR_TOP.W*BAR_CONTACT.W/BAR.W:BAR_CONTACT.W;
  return [x*L/2,y*BAR_CONTACT.H/2,z*W/2];
}))));
/**
 * Contact shape. In the tower a bar is a full cuboid: the taper leaves the outer cross bars
 * balanced on the edge of the ones below, which no three-bar pattern survives. Loose, it is the
 * real tapered bar, so it comes to rest on its slanted flanks as the artwork shows it.
 */
const shapeOf=(loose:boolean)=>{
  const cuboid=RAPIER.ColliderDesc.cuboid(BAR_CONTACT.L/2,BAR_CONTACT.H/2,BAR_CONTACT.W/2);
  return ((loose?RAPIER.ColliderDesc.convexHull(TAPER):null)??cuboid).setMass(BAR_MASS).setFriction(BAR_FRICTION)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(BAR_RESTITUTION);
};
let ready:Promise<void>|undefined;
export async function createDynamics():Promise<Dynamics> {
  ready??=RAPIER.init();await ready;
  let world:RAPIER.World;
  let bodies=new Map<number,RAPIER.RigidBody>();
  /** Bars currently wearing their real tapered shape. */
  const tapered=new Set<number>();
  let quietTime=0,top=0;
  let robot:RAPIER.RigidBody[]=[];
  /** The machine's solid pieces, and which bars already meet its base and its arm. */
  let pieces:{collider:RAPIER.Collider;centre:RAPIER.Vector3;radius:number;group:number}[]=[];
  const meets=new Map<number,number>();
  /** Whether the bar is already inside a piece of the machine: it must come clear before it can hit it, or it would be shot out. */
  const inside=(bar:RAPIER.Collider,member:number)=>pieces.some(({collider,centre,radius,group:g})=>{
    if(g!==member)return false;
    const body=collider.parent()!,o=body.translation(),q=body.rotation(),p=bar.translation();
    const t={x:2*(q.y*centre.z-q.z*centre.y),y:2*(q.z*centre.x-q.x*centre.z),z:2*(q.x*centre.y-q.y*centre.x)};
    const c={x:o.x+centre.x+q.w*t.x+q.y*t.z-q.z*t.y,y:o.y+centre.y+q.w*t.y+q.z*t.x-q.x*t.z,z:o.z+centre.z+q.w*t.z+q.x*t.y-q.y*t.x};
    if(Math.hypot(c.x-p.x,c.y-p.y,c.z-p.z)>radius+BAR.L*.6)return false;
    return (bar.contactCollider(collider,0)?.distance??0)<-GRAZE;
  });
  const reset=()=>{
    world?.free();world=new RAPIER.World({x:0,y:-9.81,z:0});
    // Solid metal: stiff contacts so a 1.3 m stack neither sags nor sways like rubber.
    world.integrationParameters.contact_natural_frequency=800;world.numSolverIterations=32;
    world.integrationParameters.lengthUnit=.1;
    world.integrationParameters.normalizedAllowedLinearError=.0005;
    world.integrationParameters.normalizedPredictionDistance=.01;
    bodies=new Map();tapered.clear();quietTime=0;robot=[];pieces=[];meets.clear();
    // Polished concrete: metal skids a little and gives a dull, short bounce.
    world.createCollider(RAPIER.ColliderDesc.cuboid(20,.1,20).setTranslation(0,-.1,0).setFriction(CONCRETE_FRICTION).setRestitution(CONCRETE_RESTITUTION).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max));
    // The supply cables: heavy rubber lying on the slab, solid to every bar that lands on them.
    for(const {a,b,r} of CABLE_LINKS){
      const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]] as const,l=Math.hypot(...d);
      // Shortest turn from the capsule's own +Y axis to the link's direction.
      const q={x:d[2]/l,y:0,z:-d[0]/l,w:1+d[1]/l},n=Math.hypot(q.x,q.z,q.w);
      world.createCollider(RAPIER.ColliderDesc.capsule(l/2,r).setTranslation((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
        .setRotation({x:q.x/n,y:0,z:q.z/n,w:q.w/n}).setFriction(CABLE_FRICTION).setRestitution(0));
    }
  };reset();
  /**
   * Push one bar in a copy of the world and watch the rest of the tower. A generator: each
   * next() runs a couple of coarse steps, so the live scene can spread a probe over frames.
   */
  function* probe(s:Sim,index:number,side:number):Generator<void,{index:number;stable:boolean;motion:number}|undefined,void> {
    const original=bodies.get(index),bar=s.bars[index];if(!original||!bar)return undefined;
    const pulled=RAPIER.World.restoreSnapshot(world.takeSnapshot()),moving=pulled.getRigidBody(original.handle);
    if(!moving){pulled.free();return undefined;}
    // A coarser solver than the live world is plenty to tell a settle from the onset of a fall.
    pulled.numSolverIterations=PROBE_ITERATIONS;pulled.timestep=1/60;
    let motion=0,stable=true;
    const observe=()=>{
      for(const [i,body] of bodies){
        const b=s.bars[i];if(!b?.inTower||i===index)continue;
        const other=pulled.getRigidBody(body.handle);if(!other)continue;
        const p=other.translation(),q=other.rotation(),displacement=Math.hypot(p.x-b.p[0],p.y-b.p[1],p.z-b.p[2]);
        motion=Math.max(motion,displacement);
        // A short push may settle adjacent bars by a few millimetres.  Reject
        // only a meaningful shift or lean, which is the onset of a fall.
        if(displacement>.06||Math.abs(1-2*(q.x*q.x+q.z*q.z))<.82)stable=false;
      }
    };
    try{
      moving.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
      // Probe the selected bar with the same short fingertip push used live.
      moving.collider(0).setCollisionGroups(group(SELECTED,LOOSE|TOWER));moving.collider(0).setFriction(SLIDE_FRICTION);
      const start=moving.translation(),yaw=bar.yaw;
      const end={x:start.x+Math.cos(yaw)*side*PUSH_STROKE,y:start.y,z:start.z-Math.sin(yaw)*side*PUSH_STROKE};
      for(let n=1;n<=60;n++){
        const u=n/60;moving.setNextKinematicTranslation({x:start.x+(end.x-start.x)*u,y:start.y,z:start.z+(end.z-start.z)*u});
        pulled.step();observe();yield;
      }
      for(let n=0;n<30;n++){pulled.step();observe();yield;}
    }finally{pulled.free();}
    return {index,stable,motion};
  }
  return {reset,settled:()=>quietTime>1.5,probe,chooseRemoval(s,candidates,routes=[]){
    const scores:{index:number;stable:boolean;motion:number}[]=[];
    for(const index of candidates.slice(0,3)){
      const run=probe(s,index,routes.find(route=>route.index===index)?.side??1);let step=run.next();
      while(!step.done)step=run.next();
      if(step.value)scores.push(step.value);
    }
    const rank=new Map(candidates.map((index,position)=>[index,position]));
    scores.sort((a,b)=>Number(b.stable)-Number(a.stable)||
      (Math.abs(a.motion-b.motion)<.002?(rank.get(a.index)??Infinity)-(rank.get(b.index)??Infinity):a.motion-b.motion));
    s.removalScores=scores;
    // Do not turn a known-unstable probe into a live extraction. The tower remains
    // untouched until another bar has a stable route.
    return scores.find(score=>score.stable)?.index;
  },step(s,dt){
    for(const [i,b] of s.bars.entries()){
      let body=bodies.get(i);
      // Recreate on release: a former kinematic body keeps solver state that kicks it on handover.
      if(body&&!(s.active===i&&s.carry)&&body.bodyType()===RAPIER.RigidBodyType.KinematicPositionBased){world.removeRigidBody(body);bodies.delete(i);body=undefined;}
      if(!body){
        body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...b.p).setRotation(b.q??{x:0,y:Math.sin(b.yaw/2),z:0,w:Math.cos(b.yaw/2)}).setLinearDamping(.85).setAngularDamping(1.2).setCcdEnabled(true));
        world.createCollider(shapeOf(!b.inTower),body);bodies.set(i,body);
        if(b.inTower)tapered.delete(i);else tapered.add(i);
      }else if(tapered.has(i)===b.inTower){
        world.removeCollider(body.collider(0),false);world.createCollider(shapeOf(!b.inTower),body);
        if(b.inTower)tapered.delete(i);else tapered.add(i);
      }
      const look=b.inTower?0:SOFT_CCD;if(body.softCcdPrediction()!==look)body.setSoftCcdPrediction(look);
      // Damping only steadies the standing stack. Anything really moving, loose or falling with the
      // tower, is in free flight: heavy metal does not float down.
      const drift=body.linvel(),still=Math.hypot(drift.x,drift.y,drift.z)<STEADY_SPEED;
      const damping=b.inTower&&still?TOWER_DAMPING:FREE_DAMPING;
      if(body.linearDamping()!==damping.linear){body.setLinearDamping(damping.linear);body.setAngularDamping(damping.angular);}
      const kick=s.releaseKick;
      if(kick?.index===i&&body.bodyType()===RAPIER.RigidBodyType.Dynamic){
        body.setLinvel({x:kick.v[0],y:kick.v[1],z:kick.v[2]},true);body.setAngvel({x:kick.w[0],y:kick.w[1],z:kick.w[2]},true);delete s.releaseKick;
      }
      // A standing tower's bottom bars lie on the slab like gold on cement: they cannot sink into
      // it. A dynamic stack on a static floor sags into it by ~0.1 mm per story (3 mm for a full
      // tower) whatever the solver settings, so the bottom layer is fixed while the tower stands,
      // and freed the moment it is worked on or the tower falls.
      const anchored=b.inTower&&b.layer===0&&s.active!==i&&(s.phase==='build'||s.phase==='remove');
      if(s.active===i&&s.carry){
        if(body.bodyType()!==RAPIER.RigidBodyType.KinematicPositionBased)body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
      }else if(anchored){
        if(body.bodyType()!==RAPIER.RigidBodyType.Fixed){
          const p=body.translation();body.setTranslation({x:p.x,y:BAR_CONTACT.H/2,z:p.z},true);body.setBodyType(RAPIER.RigidBodyType.Fixed,true);
        }
      }else if(body.bodyType()!==RAPIER.RigidBodyType.Dynamic){
        body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
        body.setTranslation({x:b.p[0],y:b.p[1],z:b.p[2]},true);body.setRotation(b.q??{x:0,y:Math.sin(b.yaw/2),z:0,w:Math.cos(b.yaw/2)},true);
        body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
      }
      // The bar the hand works on: a pulled bar that has been let go falls like any other.
      const selected=s.active===i&&!(s.phase==='remove'&&s.released);
      // Carried, it is a kinematic hold that meets bars but not its own fingers; otherwise
      // it also meets the pushing fingertip.
      // Held, the bar meets loose bars only; set down or pushed, it rests on and drags the stack.
      const down=s.phase==='collapse'||s.phase==='rest',slot=b.inTower?placement(b.layer*3+b.slot,s.tower):undefined;
      const falling=!!slot&&(s.phase==='collapse'||!still||Math.hypot(b.p[0]-slot.x,b.p[2]-slot.z)>OFF_SLOT);
      const may=selected||b.inTower&&!falling?0:b.inTower||down||body.translation().y>PILE?BASE|ARM:BASE;
      let machine=(meets.get(i)??0)&may;
      for(const part of [BASE,ARM])if(may&part&&!(machine&part)&&!inside(body.collider(0),part))machine|=part;
      meets.set(i,machine);
      const groups=!selected?(b.inTower?group(TOWER,LOOSE|SELECTED|TOWER|machine):group(LOOSE,LOOSE|SELECTED|ROBOT|TOWER|machine))
        :s.carry?group(SELECTED,LOOSE):group(SELECTED,LOOSE|ROBOT|TOWER);
      body.collider(0).setCollisionGroups(groups);
      // The selected bar slides alone while pushed home, and through a careful extraction
      // until it is let go; at rest it grips like every other bar.
      const sliding=selected&&(s.pushing||s.carry||s.phase==='remove'&&!s.released);
      body.collider(0).setFriction(sliding?SLIDE_FRICTION:BAR_FRICTION);
    }
    const sticks=robotContacts(s.tool,s.toolYaw,s.jaw,s.rig,s.toolTilt,s.toolRoll),contacts:{p:Vec;q:Quat}[]=[...sticks];
    const joints=s.joints??solveIK(s.tool,s.toolYaw,s.rig,s.toolTilt,undefined,s.toolRoll);
    for(const link of LINKS)contacts.push(linkPose(link,joints,s.rig));
    if(!robot.length){
      for(const contact of sticks){
        const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...contact.p).setRotation(contact.q));
        const groups=contact.name.startsWith('finger-')?group(ROBOT,LOOSE):group(ROBOT,0);
        world.createCollider(RAPIER.ColliderDesc.capsule(contact.halfHeight,contact.radius).setFriction(.35).setCollisionGroups(groups),body);
        robot.push(body);
      }
      for(const [n,link] of LINKS.entries()){
        const pose=contacts[sticks.length+n]!,member=link==='Base'?BASE:ARM;
        const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...pose.p).setRotation(pose.q));
        for(const points of shape[link]){
          const v=new Float32Array(points.map(x=>x/1000*ROBOT_SCALE)),desc=RAPIER.ColliderDesc.convexHull(v);if(!desc)continue;
          const centre={x:0,y:0,z:0};for(let k=0;k<v.length;k+=3){centre.x+=v[k]!*3/v.length;centre.y+=v[k+1]!*3/v.length;centre.z+=v[k+2]!*3/v.length;}
          let radius=0;for(let k=0;k<v.length;k+=3)radius=Math.max(radius,Math.hypot(v[k]!-centre.x,v[k+1]!-centre.y,v[k+2]!-centre.z));
          pieces.push({collider:world.createCollider(desc.setFriction(ROBOT_FRICTION).setRestitution(ROBOT_RESTITUTION).setCollisionGroups(group(member,LOOSE|TOWER)),body),centre,radius,group:member});
        }
        robot.push(body);
      }
    }
    // The stick figure is there for its fingers; the arm itself is the solid machine above.
    // While pushing, the fingers touch only the pushed bar. Deconstruction otherwise reaches the
    // tower only through the held bar; in construction the open hand may nudge loose bars, but closing
    // jaws or a hand without room would crush them, so those meet nothing.
    // Setting a turned bar down, the open fingers carry it until they are drawn from under it.
    robot.slice(0,sticks.length).forEach((body,index)=>body.collider(0).setCollisionGroups(
      index<4?group(ROBOT,0):s.pushing||settingDown(s)?group(ROBOT,SELECTED):s.phase==='remove'||s.closed||s.handClear===false?group(ROBOT,0):group(ROBOT,LOOSE)));
    const robotStarts=robot.map(body=>({p:body.translation(),q:body.rotation()}));
    // Fixed substeps keep stacking and contact independent of render frame rate. While a bar is
    // falling or tumbling fast, refine them: a heavy bar landing on another at 1/120 s drives it
    // millimetres into the concrete, and it pops back out as a strange bounce. A bar tipping
    // off the hand lands on an edge that moves faster than its centre, so that is finest from the start.
    const steps=Math.max(1,Math.ceil(dt*(top>IMPACT_BAR||settingDown(s)?480:top>FAST_BAR?240:120)));world.timestep=dt/steps;
    const held=bodies.get(s.active),bar=s.bars[s.active],start=held?.translation(),startQ=held?.rotation();
    for(let i=0;i<steps;i++){
      const u=(i+1)/steps;
      robot.forEach((body,j)=>{
        const start=robotStarts[j],end=contacts[j];if(!start||!end)return;
        body.setNextKinematicTranslation({x:start.p.x+(end.p[0]-start.p.x)*u,y:start.p.y+(end.p[1]-start.p.y)*u,z:start.p.z+(end.p[2]-start.p.z)*u});
        const sign=start.q.x*end.q.x+start.q.y*end.q.y+start.q.z*end.q.z+start.q.w*end.q.w<0?-1:1;
        const q={x:start.q.x+(end.q.x*sign-start.q.x)*u,y:start.q.y+(end.q.y*sign-start.q.y)*u,z:start.q.z+(end.q.z*sign-start.q.z)*u,w:start.q.w+(end.q.w*sign-start.q.w)*u};
        const n=Math.hypot(q.x,q.y,q.z,q.w);body.setNextKinematicRotation({x:q.x/n,y:q.y/n,z:q.z/n,w:q.w/n});
      });
      if(s.carry&&held&&bar&&start&&startQ){
        held.setNextKinematicTranslation({x:start.x+(bar.p[0]-start.x)*u,y:start.y+(bar.p[1]-start.y)*u,z:start.z+(bar.p[2]-start.z)*u});
        const q=bar.q??{x:0,y:Math.sin(bar.yaw/2),z:0,w:Math.cos(bar.yaw/2)};
        // q and -q are the same pose: blend the short way, or the bar would tumble through a full turn.
        const k=startQ.x*q.x+startQ.y*q.y+startQ.z*q.z+startQ.w*q.w<0?-1:1;
        const r={x:startQ.x+(q.x*k-startQ.x)*u,y:startQ.y+(q.y*k-startQ.y)*u,z:startQ.z+(q.z*k-startQ.z)*u,w:startQ.w+(q.w*k-startQ.w)*u},n=Math.hypot(r.x,r.y,r.z,r.w);
        held.setNextKinematicRotation({x:r.x/n,y:r.y/n,z:r.z/n,w:r.w/n});
      }
      world.step();
    }
    let fallen=false,quiet=true;top=0;
    for(const [i,body] of bodies){
      const b=s.bars[i];if(!b||(s.active===i&&s.carry))continue;
      const p=body.translation(),q=body.rotation();b.p=[p.x,p.y,p.z];b.q={...q};
      const v=body.linvel(),a=body.angvel(),speed=Math.hypot(v.x,v.y,v.z);if(speed>.025||Math.hypot(a.x,a.y,a.z)>.1)quiet=false;
      top=Math.max(top,speed);
      // Flat either way up is standing; only a real lean or drop is a fall.
      if(b.inTower&&b.layer>1&&(Math.abs(1-2*(q.x*q.x+q.z*q.z))<.85||p.y<(b.layer+.5)*BAR.H*.75))fallen=true;
    }
    quietTime=quiet?quietTime+dt:0;return fallen;
  }};
}

