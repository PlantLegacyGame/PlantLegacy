/**
 * The frame's grade: linear HDR scene, bloom, ACES, sRGB.
 *
 * The environment used to be drawn straight to the canvas with
 * `LinearToneMapping`, so the brightest things in the world - the sun's disc,
 * the sky at noon, a sun path on water - clipped to flat white and the picture
 * had no glare. LOWLIGHT gets most of its look from a final pass, and this is
 * the same idea at the scale this game can afford: the scene renders into a
 * half-float target, a quarter-res bloom chain adds the light that spills out
 * of the brightest pixels, and one composite runs the filmic curve and the
 * sRGB encode.
 *
 * Two rules keep the pass honest:
 *
 * - **One tone curve, in one place.** Materials render linear and untone-mapped;
 *   the composite is the only thing that maps to a display. Anything drawn by
 *   this renderer - soil, water, sky, plants - goes through the same curve, so
 *   there is no seam between layers.
 * - **The bloom is measured in the same space the scene is.** It is built from
 *   linear light, not from already-encoded pixels, so a highlight at 8.0 blooms
 *   eight times as hard as one at 1.0 instead of both sitting at white.
 *
 * The cost is one full-screen composite plus three small passes (a quarter-res
 * bright pass and two downsamples). Measured on this machine at 1.32 Mpx, the
 * whole chain is ~2.4 ms; at the game's usual 0.5-0.9 Mpx it is around 1 ms.
 */
import * as THREE from 'three';

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uKnee;
  // 1 keeps non-finite scene texels out of the bloom chain (the safety net), 0 is
  // the old behaviour. A uniform rather than an edit so the guard can be A/B'd in
  // one view without recompiling the pass.
  uniform float uNaNGuard;
  varying vec2 vUv;

  vec3 tap(vec2 offset) {
    return texture2D(tScene, vUv + offset * uTexel).rgb;
  }

  void main() {
    // Four taps on the quarter-res grid: the average is a cheap box filter, and
    // averaging before the threshold keeps a single hot pixel from flickering
    // the whole glow as the camera moves.
    vec3 colour = (
      tap(vec2(-0.5, -0.5)) +
      tap(vec2(0.5, -0.5)) +
      tap(vec2(-0.5, 0.5)) +
      tap(vec2(0.5, 0.5))
    ) * 0.25;
    // A non-finite texel must not become a black rectangle. This is a safety
    // net, not a fix: the material that writes the bad value is still to be found.
    //
    // Everything after this point is a box filter: the bright pass averages, the
    // three downsamples average again, and the composite adds the result to the
    // scene. A NaN survives every one of those untouched and spreads outwards by
    // one tap per level, so a single bad texel - from any material in the world -
    // reappears as a set of axis-aligned squares, which ACES then pins to black.
    // Measured on the night rain view, with the guard off and the guard on in the
    // same frame: 75 non-finite texels out of 432,470 at 4000 drops, 38 at 2000,
    // 15 at 1000, 0 with the drops not drawn - i.e. dozens of black rectangles in
    // the frame, none of them with the guard on. NaN compares unequal to itself,
    // so this is the test that catches it before it can be smeared any further.
    if (uNaNGuard > 0.5 && (colour.r != colour.r || colour.g != colour.g || colour.b != colour.b)) {
      colour = vec3(0.0);
    }
    float luma = max(max(colour.r, colour.g), colour.b);
    // A soft knee: a hard threshold makes the bloom pop on and off as a
    // surface crosses the cutoff, which reads as flicker on moving water.
    float weight = max(luma - uThreshold, 0.0);
    weight = (weight * weight) / max(weight + uKnee, 1e-4);
    gl_FragColor = vec4(colour * (weight / max(luma, 1e-4)), 1.0);
  }
`;

const DOWN_FRAGMENT = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uTexel;
  varying vec2 vUv;

  vec3 tap(vec2 offset) {
    return texture2D(tSource, vUv + offset * uTexel).rgb;
  }

  void main() {
    // A 4-tap box on the diagonal: with bilinear filtering each tap already
    // averages four texels, so this is a 4x4 footprint for four fetches. Wide
    // enough that the glow has no stair-steps at the resolutions used here.
    vec3 colour = (
      tap(vec2(-1.0, -1.0)) +
      tap(vec2(1.0, -1.0)) +
      tap(vec2(-1.0, 1.0)) +
      tap(vec2(1.0, 1.0))
    ) * 0.25;
    gl_FragColor = vec4(colour, 1.0);
  }
`;

/**
 * Dev-only: one texel per scene texel, white where the scene is not a number.
 *
 * Point-sampled from the same size, so the output is a per-texel mask of the HDR
 * target. A shader that writes NaN is invisible in the drawn frame - ACES pins
 * it to black, and the bloom chain smears it - so the only way to see the fault
 * is to read the target itself.
 */
const SCAN_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  varying vec2 vUv;

  float broken(float v) {
    // NaN is unequal to itself; an infinity is not, so the range test catches it.
    float notANumber = (v == v) ? 0.0 : 1.0;
    float notFinite = (abs(v) < 1e30) ? 0.0 : 1.0;
    return max(notANumber, notFinite);
  }

  void main() {
    vec3 scene = texture2D(tScene, vUv).rgb;
    gl_FragColor = vec4(broken(scene.r), broken(scene.g), broken(scene.b), 1.0);
  }
`;

const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloomNear;
  // One texel of the near bloom level, for the widened tap below.
  uniform vec2 uBloomTexel;
  uniform sampler2D tBloomMid;
  uniform sampler2D tBloomFar;
  uniform float uExposure;
  uniform float uBloomStrength;
  varying vec2 vUv;

  // Narkowicz's ACES fit. Three's own ACESFilmicToneMapping is a longer
  // polynomial with the same shape; this one is one line and is applied here
  // rather than by the renderer because the scene pass is linear.
  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  vec3 toSRGB(vec3 c) {
    vec3 low = c * 12.92;
    vec3 high = 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055;
    return mix(low, high, step(vec3(0.0031308), c));
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec3 scene = texture2D(tScene, vUv).rgb;
    // Three radii, not one: a tight glow for the sun's disc and a wide one for
    // the sky behind it. One radius is either a halo or a haze, never both.
    //
    // The near level is read with a plus-shaped tap rather than one bilinear
    // sample. Bilinear turns a bright quarter-res texel into a smooth-edged
    // *square* when it is magnified - which is exactly what a sun small enough
    // to fall inside one texel became: three nested squares at 0.55/0.30/0.15.
    // Five taps spread over a texel and a half blur the square into a disc
    // while the wider footprint still keeps the glow tight around the body.
    vec2 bloomStep = uBloomTexel * 1.5;
    vec3 nearGlow =
      texture2D(tBloomNear, vUv).rgb * 0.40 +
      texture2D(tBloomNear, vUv + vec2(bloomStep.x, 0.0)).rgb * 0.15 +
      texture2D(tBloomNear, vUv - vec2(bloomStep.x, 0.0)).rgb * 0.15 +
      texture2D(tBloomNear, vUv + vec2(0.0, bloomStep.y)).rgb * 0.15 +
      texture2D(tBloomNear, vUv - vec2(0.0, bloomStep.y)).rgb * 0.15;
    vec3 bloom =
      nearGlow * 0.55 +
      texture2D(tBloomMid, vUv).rgb * 0.30 +
      texture2D(tBloomFar, vUv).rgb * 0.15;
    vec3 colour = scene + bloom * uBloomStrength;
    colour *= uExposure;
    colour = aces(colour);
    colour = toSRGB(colour);
    // ACES leaves the midtones a little flat at this exposure. A gentle
    // S-curve restores the contrast the old linear output had, without the
    // clipped highlights that came with it.
    colour = mix(colour, colour * colour * (3.0 - 2.0 * colour), 0.14);
    // One bit of noise stops the sky's gradient from banding on an 8-bit
    // display, which is exactly where a large smooth dome shows it first.
    colour += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(colour, 1.0);
  }
`;

export interface PostOptions {
  /** How much of the bloom is added back, 0 disables the glow. */
  bloomStrength?: number;
  /** Linear luminance where the glow starts. */
  bloomThreshold?: number;
  /** Width of the soft knee above the threshold. */
  bloomKnee?: number;
}

export class PostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly brightMaterial: THREE.ShaderMaterial;
  private readonly downMaterial: THREE.ShaderMaterial;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly bloomNear: THREE.WebGLRenderTarget;
  private readonly bloomMid: THREE.WebGLRenderTarget;
  private readonly bloomFar: THREE.WebGLRenderTarget;
  /** Dev-only scratch target for the non-finite scan; null until first used. */
  private scanTarget: THREE.WebGLRenderTarget | null = null;
  private scanMaterial: THREE.ShaderMaterial | null = null;

  private width = 1;
  private height = 1;
  private enabledNow = true;

  constructor(renderer: THREE.WebGLRenderer, options: PostOptions = {}) {
    this.renderer = renderer;
    const strength = options.bloomStrength ?? 0.62;
    const threshold = options.bloomThreshold ?? 0.82;
    const knee = options.bloomKnee ?? 0.38;

    const targetOptions: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
      ...targetOptions,
      depthBuffer: true,
      // The canvas has antialias:true, but a render target does not inherit it.
      // Four samples keeps the horizon and the plant's edges as clean as they
      // were before the frame went through a target at all.
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    this.sceneTarget.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.bloomNear = new THREE.WebGLRenderTarget(1, 1, targetOptions);
    this.bloomMid = new THREE.WebGLRenderTarget(1, 1, targetOptions);
    this.bloomFar = new THREE.WebGLRenderTarget(1, 1, targetOptions);

    this.brightMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uThreshold: { value: threshold },
        uKnee: { value: knee },
        uNaNGuard: { value: 1 },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.downMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tSource: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: DOWN_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        tBloomNear: { value: this.bloomNear.texture },
        tBloomMid: { value: this.bloomMid.texture },
        tBloomFar: { value: this.bloomFar.texture },
        uBloomTexel: { value: new THREE.Vector2(1, 1) },
        uExposure: { value: 1 },
        uBloomStrength: { value: strength },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    // The scene is linear now. Every material in the world ends with
    // `#include <colorspace_fragment>`, which becomes an identity under a
    // linear output space, and the composite is the only encoder.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.setSize(size.x, size.y);
  }

  get enabled(): boolean {
    return this.enabledNow;
  }

  /** Turn the pass off and hand tone mapping back to the renderer. */
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabledNow) return;
    this.enabledNow = enabled;
    this.renderer.toneMapping = enabled ? THREE.NoToneMapping : THREE.LinearToneMapping;
    this.renderer.outputColorSpace = enabled ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sceneTarget.setSize(w, h);
    // Half res, then two more halvings. The near level carries the sun's disc
    // and its path on water, and it used to be a quarter: a quarter-res texel is
    // a 4x4 block of screen, so a sun a few pixels wide was thresholded into a
    // single texel and magnified into one axis-aligned square per level. Half res
    // halves that block and the widened tap in the composite does the rest. The
    // far levels carry the sky's glow, which has no detail to lose.
    const q = (divisor: number): [number, number] => [
      Math.max(1, Math.ceil(w / divisor)),
      Math.max(1, Math.ceil(h / divisor)),
    ];
    this.bloomNear.setSize(...q(2));
    this.bloomMid.setSize(...q(8));
    this.bloomFar.setSize(...q(16));
    (this.brightMaterial.uniforms.uTexel.value as THREE.Vector2).set(
      1 / this.bloomNear.width,
      1 / this.bloomNear.height,
    );
    (this.compositeMaterial.uniforms.uBloomTexel.value as THREE.Vector2).set(
      1 / this.bloomNear.width,
      1 / this.bloomNear.height,
    );
  }

  /** Draw the scene through the grade and leave the canvas holding the result. */ render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    exposure: number,
  ): void {
    const renderer = this.renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.setSize(size.x, size.y);

    const previousTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sceneTarget);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    this.quad.material = this.brightMaterial;
    renderer.setRenderTarget(this.bloomNear);
    renderer.render(this.quadScene, this.quadCamera);

    const down = this.downMaterial.uniforms;
    this.quad.material = this.downMaterial;
    down.tSource.value = this.bloomNear.texture;
    (down.uTexel.value as THREE.Vector2).set(
      0.5 / this.bloomNear.width,
      0.5 / this.bloomNear.height,
    );
    renderer.setRenderTarget(this.bloomMid);
    renderer.render(this.quadScene, this.quadCamera);

    down.tSource.value = this.bloomMid.texture;
    (down.uTexel.value as THREE.Vector2).set(0.5 / this.bloomMid.width, 0.5 / this.bloomMid.height);
    renderer.setRenderTarget(this.bloomFar);
    renderer.render(this.quadScene, this.quadCamera);

    this.compositeMaterial.uniforms.uExposure.value = exposure;
    this.quad.material = this.compositeMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
    renderer.setRenderTarget(previousTarget);
  }

  /** Dev: turn the non-finite guard on or off without recompiling the pass. */
  setNaNGuard(enabled: boolean): void {
    this.brightMaterial.uniforms.uNaNGuard.value = enabled ? 1 : 0;
  }

  /**
   * Dev: count the non-finite texels in the HDR scene target and report the first.
   *
   * The drawn frame cannot show them. ACES pins a NaN to black and the bloom
   * chain spreads it, so the fault has to be read out of the target instead: the
   * scene is copied through a mask shader into an 8-bit target (one white channel
   * per broken channel) and that target is read back. The read is bottom-up, as
   * GL is, so the row is flipped to match a screenshot.
   *
   * One full-screen pass and one readback, run only when a dev asks for it.
   */
  scanNonFinite(): {
    found: boolean;
    x: number;
    y: number;
    channel: 'r' | 'g' | 'b' | null;
    nonFinite: number;
    scanned: number;
    width: number;
    height: number;
  } {
    const renderer = this.renderer;
    const width = this.width;
    const height = this.height;
    if (!this.scanTarget || this.scanTarget.width !== width || this.scanTarget.height !== height) {
      this.scanTarget?.dispose();
      this.scanTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
    }
    this.scanMaterial ??= new THREE.ShaderMaterial({
      uniforms: { tScene: { value: this.sceneTarget.texture } },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: SCAN_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const previousTarget = renderer.getRenderTarget();
    const previousMaterial = this.quad.material;
    this.quad.material = this.scanMaterial;
    renderer.setRenderTarget(this.scanTarget);
    renderer.render(this.quadScene, this.quadCamera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(this.scanTarget, 0, 0, width, height, pixels);
    renderer.setRenderTarget(previousTarget);
    this.quad.material = previousMaterial;

    let nonFinite = 0;
    let firstX = -1;
    let firstY = -1;
    let firstChannel: 'r' | 'g' | 'b' | null = null;
    for (let i = 0; i < width * height; i += 1) {
      const r = pixels[i * 4] ?? 0;
      const g = pixels[i * 4 + 1] ?? 0;
      const b = pixels[i * 4 + 2] ?? 0;
      if (r === 0 && g === 0 && b === 0) continue;
      nonFinite += 1;
      if (firstChannel !== null) continue;
      firstX = i % width;
      firstY = height - 1 - Math.floor(i / width);
      firstChannel = r !== 0 ? 'r' : g !== 0 ? 'g' : 'b';
    }

    return {
      found: nonFinite > 0,
      x: firstX,
      y: firstY,
      channel: firstChannel,
      nonFinite,
      scanned: width * height,
      width,
      height,
    };
  }

  dispose(): void {
    this.sceneTarget.dispose();
    this.bloomNear.dispose();
    this.bloomMid.dispose();
    this.bloomFar.dispose();
    this.scanTarget?.dispose();
    this.scanMaterial?.dispose();
    this.quad.geometry.dispose();
    this.brightMaterial.dispose();
    this.downMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}
