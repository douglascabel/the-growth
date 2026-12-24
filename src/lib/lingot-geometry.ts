import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BAR, BAR_TOP } from './growth-sim';

// Supplied STL: +X length, +Y embossed top, +Z width. Do not rotate X.
export function normalizeLingot(source:THREE.BufferGeometry,preserveNormals=false) {
  const g=source.clone();g.computeBoundingBox();
  const bounds=g.boundingBox;if(!bounds)return g;
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  g.translate(-center.x,-center.y,-center.z);
  g.scale(BAR.L/size.x,BAR.H/size.y,BAR.W/size.z);
  // Preserve precomputed normals for dense GLB meshes; rebuild OBJ/fallback normals with crisp bar edges.
  if(preserveNormals&&g.getAttribute('normal'))return g;
  g.deleteAttribute('normal');return toCreasedNormals(mergeVertices(g,1e-6),Math.PI/3);
}
/**
 * The displayed bar: a rounded box tapered to the artwork's proportions, with exact normals.
 * Its faces are truly flat, so polished gold mirrors the room cleanly; the decimated scan it
 * replaces was very slightly crumpled, which gold shows as jagged dark facets.
 */
export function lingotGeometry(radius=.0032):THREE.BufferGeometry {
  const g=new RoundedBoxGeometry(BAR.L,BAR.H,BAR.W,3,radius),p=g.getAttribute('position'),n=g.getAttribute('normal');
  // Length and width shrink linearly with height; normals follow by the inverse transpose.
  const kx=(BAR_TOP.L/BAR.L-1)/BAR.H,kz=(BAR_TOP.W/BAR.W-1)/BAR.H,v=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),sx=1+kx*(y+BAR.H/2),sz=1+kz*(y+BAR.H/2),nx=n.getX(i)/sx,nz=n.getZ(i)/sz;
    p.setXYZ(i,x*sx,y,z*sz);v.set(nx,n.getY(i)-nx*x*kx-nz*z*kz,nz).normalize();n.setXYZ(i,v.x,v.y,v.z);
  }
  return g;
}
/** Wear textures repeat about every 12 cm. */
const WEAR_TILE=.12;
/**
 * The idle bars' geometry: the same tapered bar in 44 triangles. Six flat faces joined by single
 * bevels whose normals run from one face to the next, so edges catch the light like the full bar's.
 */
export function lightLingotGeometry(bevel=.0026):THREE.BufferGeometry {
  const p:number[]=[],n:number[]=[],uv:number[]=[],uv1:number[]=[],index:number[]=[],at=new Map<string,number>();
  const half=[BAR.L/2,BAR.H/2,BAR.W/2] as const,side=(BAR.W-BAR_TOP.W)/2/BAR.H,end=(BAR.L-BAR_TOP.L)/2/BAR.H;
  const slope=[end,0,side];
  /** Corner (sx,sy,sz) as it lies on the face across `axis`. */
  const corner=(axis:number,s:readonly [number,number,number],face=false)=>{
    const stamped=face&&axis===1&&s[1]>0,key=`${axis}${s}${stamped}`,known=at.get(key);if(known!==undefined)return known;
    const v=half.map((h,i)=>s[i]!*(i===axis?h:h-bevel)),taper=v[1]!+BAR.H/2;
    v[0]=v[0]!-s[0]*end*taper;v[2]=v[2]!-s[2]*side*taper;
    const m=[0,0,0];m[axis]=s[axis]!;if(axis!==1)m[1]=slope[axis]!;const l=Math.hypot(...m),i=p.length/3;
    p.push(...v);n.push(...m.map(k=>k/l));
    uv.push((axis===0?v[2]!:v[0]!)/WEAR_TILE,(axis===1?v[2]!:v[1]!)/WEAR_TILE);
    // Only the top face itself carries the stamp; the bevels round it point at the maps' flat corner.
    uv1.push(stamped?v[0]!/BAR.L+.5:.005,stamped?.5-v[2]!/BAR.W:.995);
    at.set(key,i);return i;
  };
  const triangle=(a:number,b:number,c:number)=>{
    // Wound to face away from the bar's centre.
    const [A,B,C]=[a,b,c].map(i=>new THREE.Vector3().fromArray(p,i*3)) as [THREE.Vector3,THREE.Vector3,THREE.Vector3];
    const out=B.clone().sub(A).cross(C.clone().sub(A)).dot(A.clone().add(B).add(C))>0;index.push(a,...(out?[b,c]:[c,b]));
  };
  const signs=[-1,1] as const;
  for(let axis=0;axis<3;axis++){
    const u=(axis+1)%3,w=(axis+2)%3,put=(a:number,b:number,c:number)=>{const s=[0,0,0];s[axis]=a;s[u]=b;s[w]=c;return s as [number,number,number];};
    for(const a of signs){const q=[put(a,-1,-1),put(a,1,-1),put(a,1,1),put(a,-1,1)].map(s=>corner(axis,s,true));triangle(q[0]!,q[1]!,q[2]!);triangle(q[0]!,q[2]!,q[3]!);}
    // Bevels along this axis, between the two faces it runs beside.
    for(const b of signs)for(const c of signs){
      const q=[corner(u,put(-1,b,c)),corner(u,put(1,b,c)),corner(w,put(1,b,c)),corner(w,put(-1,b,c))];triangle(q[0]!,q[1]!,q[2]!);triangle(q[0]!,q[2]!,q[3]!);
    }
  }
  for(const a of signs)for(const b of signs)for(const c of signs)triangle(corner(0,[a,b,c]),corner(1,[a,b,c]),corner(2,[a,b,c]));
  const g=new THREE.BufferGeometry();g.setIndex(index);
  for(const [name,data,size] of [['position',p,3],['normal',n,3],['uv',uv,2],['uv1',uv1,2]] as const)g.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
  return g;
}
/**
 * Two UV sets for a normalized, non-indexed lingot. `uv` box-projects each face for the
 * tiling wear maps. `uv1` maps the flat stamped top onto the baked relief and cavity maps
 * (whole bar length and width, image rows running along +Z); every other face points at
 * the maps' flat corner.
 */
export function addLingotUVs(g:THREE.BufferGeometry):THREE.BufferGeometry {
  const p=g.getAttribute('position'),count=p.count,uv=new Float32Array(count*2),uv1=new Float32Array(count*2);
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),n=new THREE.Vector3();
  for(let t=0;t+2<count;t+=3){
    a.fromBufferAttribute(p,t);b.fromBufferAttribute(p,t+1);c.fromBufferAttribute(p,t+2);
    n.subVectors(b,a).cross(c.clone().sub(a)).normalize();
    const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z),top=n.y>.95;
    for(let k=0;k<3;k++){
      const v=k===0?a:k===1?b:c,i=t+k;
      const [s1,s2]=ay>=ax&&ay>=az?[v.x,v.z]:ax>=az?[v.z,v.y]:[v.x,v.y];
      uv[i*2]=s1/WEAR_TILE;uv[i*2+1]=s2/WEAR_TILE;
      uv1[i*2]=top?v.x/BAR.L+.5:.005;uv1[i*2+1]=top?1-(v.z/BAR.W+.5):.995;
    }
  }
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('uv1',new THREE.BufferAttribute(uv1,2));
  return g;
}
