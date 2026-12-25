import * as THREE from "three";

/**
 * How daylight falls across the hall. The room's cube photo gives the right amount and colour of
 * indirect light, but only for the spot it was taken from. This works out, on a coarse grid and for
 * the six axis directions, how much more or less daylight every other place gets: bright under the
 * skylights and across from the windows, dim in the corners and under the eaves.
 */

/** A rectangular opening: centre, half-extents along its two edges, inward normal. */
export type Opening = { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; n: THREE.Vector3; frosted?: boolean };
/** Radiance through an opening relative to the sky: open sky, the street below the roofline, sandblasted glass. */
const SKY = 1, STREET = .22, FROST = .3, ROOFLINE = Math.sin(32 * Math.PI / 180);
/** Light the room's own surfaces pass on, as a share of the floor's average daylight. */
const BOUNCE = 1.2;
/** Light is taken at least this far (m) from the walls: pale plaster passes light round a corner, it does not go dark there. */
const CLEAR = .8;
const AXES = 6;
type Cell = { p: THREE.Vector3; n: THREE.Vector3; area: number; frosted: boolean };

function cells(openings: Opening[], step = .75): Cell[] {
  return openings.flatMap(o => {
    const nu = Math.max(1, Math.round(2 * o.u.length() / step)), nv = Math.max(1, Math.round(2 * o.v.length() / step));
    const area = 4 * o.u.length() * o.v.length() / (nu * nv);
    return Array.from({ length: nu * nv }, (_, i) => ({
      p: o.c.clone().addScaledVector(o.u, (2 * (i % nu) + 1) / nu - 1).addScaledVector(o.v, (2 * Math.floor(i / nu) + 1) / nv - 1),
      n: o.n, area, frosted: !!o.frosted,
    }));
  });
}
/** Daylight arriving straight from the openings on faces looking along +x, -x, +y, -y, +z and -z. */
function direct(x: number, y: number, z: number, from: Cell[], out: Float32Array) {
  out.fill(0);
  for (const { p, n, area, frosted } of from) {
    const dx = p.x - x, dy = p.y - y, dz = p.z - z, d2 = Math.max(dx * dx + dy * dy + dz * dz, .15), d = Math.sqrt(d2);
    const facing = -(dx * n.x + dy * n.y + dz * n.z) / d;
    if (facing <= 0) continue;
    const e = (frosted ? FROST : dy / d > ROOFLINE ? SKY : STREET) * facing * area / (d2 * d * Math.PI);
    out[dx > 0 ? 0 : 1]! += e * Math.abs(dx); out[dy > 0 ? 2 : 3]! += e * Math.abs(dy); out[dz > 0 ? 4 : 5]! += e * Math.abs(dz);
  }
}

export type DaylightField = { data: Float32Array; size: [number, number, number]; min: THREE.Vector3; max: THREE.Vector3 };
/** Relative daylight on a grid filling `min`..`max`; `eye` is where the room was photographed, and scores 1. */
export function daylightField(openings: Opening[], min: THREE.Vector3, max: THREE.Vector3, eye: THREE.Vector3, size: [number, number, number] = [18, 9, 18]): DaylightField {
  const from = cells(openings), [nx, ny, nz] = size, here = new Float32Array(AXES), data = new Float32Array(nx * ny * nz * AXES);
  let floor = 0;
  for (let k = 0; k < 25; k++) { direct(min.x + (max.x - min.x) * (k % 5 + .5) / 5, .02, min.z + (max.z - min.z) * (Math.floor(k / 5) + .5) / 5, from, here); floor += here[2]! / 25; }
  const bounce = BOUNCE * floor, reference = new Float32Array(AXES);
  direct(eye.x, eye.y, eye.z, from, reference);
  const along = (a: number, b: number, t: number) => { const clear = Math.min(CLEAR, (b - a) / 2); return Math.min(b - clear, Math.max(a + clear, a + (b - a) * t)); };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    direct(along(min.x, max.x, i / (nx - 1)), min.y + (max.y - min.y) * j / (ny - 1), along(min.z, max.z, k / (nz - 1)), from, here);
    for (let a = 0; a < AXES; a++) data[((k * ny + j) * nx + i) * AXES + a] = Math.min(2.5, (here[a]! + bounce) / (reference[a]! + bounce));
  }
  return { data, size, min, max };
}

/**
 * three's bump mapping divides by zero on bars only a pixel wide. One such undefined pixel spreads
 * through blurred reflections and bloom until whole walls glow or the picture goes black, so no
 * material may write one. Applies to every shader built after this module is loaded.
 */
const GUARD = "if ( ! ( dot( outgoingLight, outgoingLight ) < 1e7 ) ) outgoingLight = vec3( 0.0 );";
if (!THREE.ShaderChunk.opaque_fragment.includes(GUARD)) THREE.ShaderChunk.opaque_fragment = `${GUARD}\n${THREE.ShaderChunk.opaque_fragment}`;

const patched = new WeakMap<THREE.Material, Set<string>>();
/** Changes a material's shader on top of whatever already changes it, under its own cache key; once per key. */
export function patchShader(material: THREE.Material, key: string, patch: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  const done = patched.get(material) ?? new Set<string>();
  if (done.has(key)) return;
  patched.set(material, done.add(key));
  const before = material.onBeforeCompile, beforeKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => { before.call(material, shader, renderer); patch(shader); };
  material.customProgramCacheKey = () => `${beforeKey}|${key}`;
  material.needsUpdate = true;
}

/** Makes a material's share of the room's indirect light follow the daylight field. */
export function daylit(materials: THREE.Material[], field: DaylightField) {
  const { size: [nx, ny, nz], data } = field;
  // Two halves along depth: faces looking to +x, -x, +y, -y, then +z, -z.
  const texels = new Uint16Array(nx * ny * nz * 2 * 4);
  for (let i = 0; i < nx * ny * nz; i++) for (let a = 0; a < AXES; a++)
    texels[(a < 4 ? i * 4 + a : (nx * ny * nz + i) * 4 + a - 4)] = THREE.DataUtils.toHalfFloat(data[i * AXES + a]!);
  const texture = new THREE.Data3DTexture(texels, nx, ny, nz * 2);
  texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const span = field.max.clone().sub(field.min);
  for (const material of materials) patchShader(material, "daylit", (shader) => {
    Object.assign(shader.uniforms, { daylight: { value: texture }, daylightMin: { value: field.min }, daylightSpan: { value: span } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDaylightAt;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvDaylightAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDaylightAt;\nuniform highp sampler3D daylight;\nuniform vec3 daylightMin;\nuniform vec3 daylightSpan;")
      .replace("#include <lights_fragment_end>", `
        #if defined( RE_IndirectDiffuse )
          vec3 dayGrid = vec3( ${nx}.0, ${ny}.0, ${nz}.0 );
          vec3 dayAt = ( clamp( ( vDaylightAt - daylightMin ) / daylightSpan, 0.0, 1.0 ) * ( dayGrid - 1.0 ) + 0.5 ) / dayGrid;
          vec4 dayA = texture( daylight, vec3( dayAt.xy, dayAt.z * 0.5 ) ), dayB = texture( daylight, vec3( dayAt.xy, dayAt.z * 0.5 + 0.5 ) );
          vec3 dayN = inverseTransformDirection( geometryNormal, viewMatrix ), dayW = dayN * dayN;
          iblIrradiance *= dayW.x * ( dayN.x > 0.0 ? dayA.x : dayA.y ) + dayW.y * ( dayN.y > 0.0 ? dayA.z : dayA.w ) + dayW.z * ( dayN.z > 0.0 ? dayB.x : dayB.y );
        #endif
        #include <lights_fragment_end>`);
  });
}
