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
export function lingotGeometry(radius=.0032,segments=5):THREE.BufferGeometry {
  const g=new RoundedBoxGeometry(BAR.L,BAR.H,BAR.W,segments,radius),p=g.getAttribute('position'),n=g.getAttribute('normal');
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
