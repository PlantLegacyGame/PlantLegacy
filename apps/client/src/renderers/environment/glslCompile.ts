/**
 * Compiles a hand-written shader in Node, with Khronos glslang in WebAssembly.
 *
 * A shader is the one part of the client nothing type-checks: three hands the
 * string to the driver, and a mistake surfaces as a link error in a browser or
 * nowhere. Imported only by `*.test.ts`, never by the app, so the 2 MB compiler
 * stays out of the bundle.
 *
 * `client: 'none'` validates ES 3.00 directly. The SPIR-V front end would have
 * demanded `#version 310 es` and an explicit location on every uniform and
 * varying, which is a dialect the browser never sees.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGlslang } from 'glslang-wasm';
import type { PaletteConfig } from '../../config/clientConfig.ts';
import { applyWorldPalette } from '../worldPalette.ts';

export type GlslStage = 'vertex' | 'fragment';

/**
 * Lines of a stage that carry a literal `undefined`, as `"<line>: <text>"`.
 *
 * three prints its parameters verbatim into `#define` and `#if`, so one missing
 * numeric parameter reaches the compiler as `#if undefined > 0` and the error
 * lands inside three's chunks instead of naming the parameter. That is exactly
 * how this harness broke once, so every assembled stage is checked for it.
 */
export function undefinedTokens(source: string): string[] {
  return source
    .split('\n')
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => /\bundefined\b/.test(line))
    .map(({ line, number }) => `${number}: ${line.trim()}`);
}

/**
 * Publish `config/palette.json` before building a material that reads it - the
 * water, the rain and the soil all resolve palette roles while they are made.
 */
export function applyConfigPalette(): void {
  const path = fileURLToPath(new URL('../../../../../config/palette.json', import.meta.url));
  const values = JSON.parse(readFileSync(path, 'utf8')).values as {
    ramps: { value: PaletteConfig['ramps'] };
    roles: { value: PaletteConfig['roles'] };
  };
  applyWorldPalette({ ramps: values.ramps.value, roles: values.roles.value });
}

/**
 * What three declares before a raw `ShaderMaterial`: matrices, the eye, and the
 * geometry attributes. Unused declarations cost nothing, so every shader gets
 * the lot instead of a per-shader table that can go stale.
 */
const THREE_PRELUDE = `precision highp float;
precision highp int;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
in vec3 position;
in vec3 normal;
in vec2 uv;`;

let compiler: ReturnType<typeof createGlslang> | null = null;

/** The compiler's errors as `line:column message`, so a failure reads. */
export async function glslErrors(
  source: string,
  stage: GlslStage,
  name = `shader.${stage}`,
): Promise<string[]> {
  compiler ??= createGlslang();
  const { diagnostics } = await (await compiler).check(source, {
    stage,
    client: 'none',
    link: true,
    name,
  });
  return diagnostics
    .filter((diagnostic) => diagnostic.severity === 'error')
    .map((diagnostic) => `${diagnostic.line}:${diagnostic.column} ${diagnostic.message}`);
}

/** A raw shader as three's WebGL2 path hands it over, plus the prelude it needs. */
export async function shaderErrors(glsl: string, stage: GlslStage): Promise<string[]> {
  const body = glsl
    .replace(/^\s*#include.*$/gm, '') // three's own chunks
    .replace(/\btexture2D\s*\(/g, 'texture(') // three's WebGL2 rewrites
    .replace(/\bgl_FragColor\b/g, 'pc_fragColor')
    .replace(/\battribute\b/g, 'in')
    .replace(/\bvarying\b/g, stage === 'vertex' ? 'out' : 'in');

  const output = stage === 'fragment' ? '\nprecision highp sampler2D;\nout vec4 pc_fragColor;' : '';
  return glslErrors(`#version 300 es\n${THREE_PRELUDE}${output}\n${body}`, stage);
}

/** The varyings a shader declares, as `type name` - what the other stage must match. */
export function varyings(glsl: string): string[] {
  return [...glsl.matchAll(/^\s*varying\s+(\w+)\s+(\w+)\s*;/gm)]
    .map((match) => `${match[1]} ${match[2]}`)
    .sort();
}
