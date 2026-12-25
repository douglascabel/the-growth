import * as THREE from "three";
import { patchShader } from "./daylight";

/**
 * What the street keeps the sun from: buildings, trees and parked cars. None of it moves, so one
 * depth picture taken from the sun serves for good, outdoors and for the leaf shade that falls
 * through the windows. The hall and what moves in it keep their own live shadow map.
 */
const HALF = 46, FAR = 170;
const map = { value: null as THREE.DepthTexture | null }, matrix = { value: new THREE.Matrix4() };

/** Lets every lit material below `root` take the street's shade. Safe to call again for late arrivals. */
export function screenSun(root: THREE.Object3D) {
  root.traverse((object) => {
    const found = (object as THREE.Mesh).material;
    for (const material of Array.isArray(found) ? found : found ? [found] : []) {
      if (!(material as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      patchShader(material, "sunscreen", (shader) => {
        Object.assign(shader.uniforms, { sunScreen: map, sunScreenMatrix: matrix });
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vSunAt;")
          .replace("#include <project_vertex>", `#include <project_vertex>
            vec4 sunAt = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
              sunAt = instanceMatrix * sunAt;
            #endif
            vSunAt = ( modelMatrix * sunAt ).xyz;`);
        shader.fragmentShader = shader.fragmentShader.replace("#include <lights_pars_begin>", `
          varying vec3 vSunAt;
          uniform highp sampler2DShadow sunScreen;
          uniform mat4 sunScreenMatrix;
          float streetSun() {
            vec3 at = ( sunScreenMatrix * vec4( vSunAt, 1.0 ) ).xyz * 0.5 + 0.5;
            if ( any( lessThan( at, vec3( 0.0 ) ) ) || any( greaterThan( at, vec3( 1.0 ) ) ) ) return 1.0;
            vec2 texel = 0.9 / vec2( textureSize( sunScreen, 0 ) );
            at.z -= 0.0009;
            float open = texture( sunScreen, at );
            open += texture( sunScreen, at + vec3( texel.x, 0.4 * texel.y, 0.0 ) ) + texture( sunScreen, at + vec3( -texel.x, -0.4 * texel.y, 0.0 ) );
            open += texture( sunScreen, at + vec3( -0.4 * texel.x, texel.y, 0.0 ) ) + texture( sunScreen, at + vec3( 0.4 * texel.x, -texel.y, 0.0 ) );
            return open * 0.2;
          }
          ${THREE.ShaderChunk.lights_pars_begin.replace("light.color = directionalLight.color;", "light.color = directionalLight.color * streetSun();")}`);
      });
    }
  });
}

/** Takes the depth picture. Everything but the street should be hidden while it runs. */
export function photographSunScreen(gl: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.Vector3, size: number) {
  const camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, FAR);
  camera.position.copy(sun).multiplyScalar(FAR / 2);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  const target = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth });
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.clear();
  gl.render(scene, camera);
  gl.setRenderTarget(before);
  matrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  map.value = depth;
  return target;
}
