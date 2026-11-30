/**
 * The program three really builds for a material, without a GPU.
 *
 * `onBeforeCompile` patches three's own standard program, so there is no shader
 * string to compile until the prefix, `#include` chunks, light counts and GLSL 3
 * conversion are all in place. Rather than reimplement that assembly - which
 * would drift from three and pin something fake - this runs three's own
 * `WebGLProgram` against a stub context that records `shaderSource`, so what
 * comes back is exactly the text three hands the driver.
 *
 * The stub answers "compiled, linked" and never touches a driver, so the strings
 * are real but the link result is ours, not the GPU's.
 */
import * as THREE from 'three';
// An internal three path, kept because `WebGLProgram` is the only way to get the
// real program text instead of a reimplementation of it. It is on three's own
// `./src/*` export map, and the package ships types beside it.
import { WebGLProgram } from 'three/src/renderers/webgl/WebGLProgram.js';

export interface ThreeProgram {
  vertex: string;
  fragment: string;
}

const VERTEX_SHADER = 35_633;
const FRAGMENT_SHADER = 35_632;

/** The material's texture slots; three turns each one into a `USE_*` define. */
const MAPS = [
  'map',
  'envMap',
  'lightMap',
  'aoMap',
  'bumpMap',
  'normalMap',
  'alphaMap',
  'emissiveMap',
  'roughnessMap',
  'metalnessMap',
  'displacementMap',
] as const;

/**
 * The scene's rig plus the counters three writes straight into `#define` and
 * `#if`: one sun, one hemisphere (what `EnvironmentRenderer` builds), no other
 * light, no shadows, no clipping. Every value has to be a number - three prints
 * it verbatim, so a missing one becomes `#if undefined > 0`.
 */
const RIG = {
  numDirLights: 1,
  numHemiLights: 1,
  numPointLights: 0,
  numSpotLights: 0,
  numSpotLightMaps: 0,
  numRectAreaLights: 0,
  numDirLightShadows: 0,
  numPointLightShadows: 0,
  numSpotLightShadows: 0,
  numSpotLightShadowsWithMaps: 0,
  numLightProbes: 0,
  numLightProbeGrids: 0,
  numSunLights: 0,
  numSunLightShadows: 0,
  numClippingPlanes: 0,
  numClipIntersection: 0,
} as const;

/** The assembled program for a standard material, with its patch applied. */
export function assembleThreeProgram(material: THREE.MeshStandardMaterial): ThreeProgram {
  if (material.type !== 'MeshStandardMaterial') {
    throw new Error(`threeProgram: only the standard program is wired up, got ${material.type}`);
  }
  const base = THREE.ShaderLib.standard;

  // The object three hands to onBeforeCompile, cloned so one material's patch
  // cannot leak into the next call.
  const shader = {
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
    uniforms: THREE.UniformsUtils.clone(base.uniforms),
  };
  material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null as never);

  const sources: Array<[number, string]> = [];
  const gl = {
    VERTEX_SHADER,
    FRAGMENT_SHADER,
    shaderSource: (shaderObject: { type: number }, source: string) =>
      sources.push([shaderObject.type, source]),
    createProgram: () => ({}),
    createShader: (type: number) => ({ type }),
    compileShader: () => {},
    attachShader: () => {},
    bindAttribLocation: () => {},
    linkProgram: () => {},
    deleteShader: () => {},
    deleteProgram: () => {},
    // Whatever three asks the driver, the stub reports success; the answer it
    // would give is decided by the compiler in the test, not here.
    getProgramParameter: () => true,
    getShaderParameter: () => true,
    getProgramInfoLog: () => '',
    getShaderInfoLog: () => '',
    getActiveUniform: () => null,
    getActiveAttrib: () => null,
    getUniformLocation: () => null,
    getAttribLocation: () => -1,
  };
  // three asks the renderer only for its context and debug flags while it
  // assembles the program.
  const renderer = {
    getContext: () => gl,
    debug: { checkShaderErrors: false, onShaderError: null },
  };

  const parameters = {
    shaderType: material.type,
    shaderName: material.name || material.type,
    isRawShaderMaterial: false,
    vertexShader: shader.vertexShader,
    fragmentShader: shader.fragmentShader,
    customDefines: Object.entries(material.defines ?? {})
      .map(([name, value]) => `#define ${name} ${value}`)
      .join('\n'),
    precision: 'highp',
    outputColorSpace: THREE.SRGBColorSpace,
    // `main.ts` sets this on the renderer.
    toneMapping: THREE.LinearToneMapping,
    ...Object.fromEntries(MAPS.map((slot) => [slot, material[slot] ?? null])),
    vertexColors: material.vertexColors,
    flatShading: material.flatShading,
    useFog: material.fog,
    opaque: !material.transparent,
    ...RIG,
  };

  new WebGLProgram(renderer as unknown as THREE.WebGLRenderer, 'shader-compile-check', parameters);

  const vertex = sources.find(([type]) => type === VERTEX_SHADER)?.[1];
  const fragment = sources.find(([type]) => type === FRAGMENT_SHADER)?.[1];
  if (!vertex || !fragment) throw new Error('threeProgram: three did not compile both stages');
  return { vertex, fragment };
}
