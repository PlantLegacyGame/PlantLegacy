import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/**
 * A quality lever that cannot move is worse than no lever: the band controller
 * would report a decision the renderer silently ignores. These are the shipped
 * defaults, so a config edit that collapses the range fails here instead of in
 * a browser.
 */
const raw = readFileSync(new URL('../../../../config/render.json', import.meta.url), 'utf8');
const config = JSON.parse(raw) as {
  values: Record<string, { value: unknown }>;
};

const numberValue = (key: string): number => {
  const entry = config.values[key];
  assert.ok(entry, `render.json is missing ${key}`);
  const value = Number(entry.value);
  assert.ok(Number.isFinite(value), `${key} is not a number`);
  return value;
};

test('the resolution lever has room above the floor', () => {
  const floor = numberValue('resolution_floor');
  const ceiling = numberValue('max_pixel_ratio');
  // The floor is where the frame stops being upscaled, so it may be 1; what it
  // may never be is above the ceiling, or the band has no lever at all. On a
  // dense display the ceiling is the display's own ratio, so the band still
  // spends from there down to 1 (1.425 -> 1.0 on the reference machine), and
  // below that it spends draw distance and then the tier.
  assert.ok(floor > 0 && floor <= 1, `resolution_floor ${floor} must be 0..1`);
  assert.ok(ceiling > 1, `max_pixel_ratio ${ceiling} leaves no room to recover`);
  assert.ok(floor < ceiling, 'the pixel-ratio range is inverted');
  assert.ok(numberValue('draw_distance_floor') < 1, 'no lever is left below the floor');
});

/**
 * The emergency floor is the one that reintroduced the blur: at 0.75 the whole
 * frame, the raymarched plant most of all, was drawn at three quarters of the
 * screen and upscaled. It may exist as a band, but never below the normal floor.
 */
test('the emergency floor never undercuts the normal floor', () => {
  const floor = numberValue('resolution_floor');
  const emergency = numberValue('resolution_floor_emergency');
  assert.ok(emergency <= 1, `resolution_floor_emergency ${emergency} must be 0..1`);
  assert.ok(
    emergency >= floor - 1e-9,
    `resolution_floor_emergency ${emergency} undercuts resolution_floor ${floor}`,
  );
});

test('the quality band is ordered and non-zero', () => {
  const min = numberValue('gpu_band_min_ms');
  const max = numberValue('gpu_band_max_ms');
  assert.ok(min > 0, 'gpu_band_min_ms must be positive');
  assert.ok(min < max, 'gpu_band_min_ms must be below gpu_band_max_ms');
  assert.ok(numberValue('quality_hold_ms') > 0, 'quality_hold_ms must be positive');
  // Load-time costs must not spend detail, and one hitch must not either.
  assert.ok(numberValue('quality_warmup_ms') > 0, 'quality_warmup_ms must skip load costs');
  const smoothing = numberValue('quality_smoothing');
  assert.ok(smoothing > 0 && smoothing < 1, 'quality_smoothing must be an EMA weight');
  const drawFloor = numberValue('draw_distance_floor');
  assert.ok(drawFloor > 0 && drawFloor <= 1, 'draw_distance_floor must be 0..1');
});

test('the hard pixel budget is a real ceiling', () => {
  const budget = numberValue('max_render_pixels');
  assert.ok(Number.isInteger(budget), 'max_render_pixels must be an integer');
  assert.ok(budget >= 500_000, `max_render_pixels ${budget} cannot draw a usable frame`);
});

test('every quality tier carries the secondary budgets', () => {
  const tiers = config.values.quality_tiers?.value;
  assert.ok(Array.isArray(tiers) && tiers.length > 0, 'quality_tiers is empty');
  let previousCover = -1;
  let previousRain = -1;
  for (const raw of tiers as Array<Record<string, unknown>>) {
    const name = String(raw.name);
    const cover = Number(raw.ground_cover_density);
    const rain = Number(raw.rain_particle_scale);
    assert.ok(cover >= 0 && cover <= 1, `${name} ground_cover_density must be 0..1`);
    assert.ok(rain >= 0 && rain <= 1, `${name} rain_particle_scale must be 0..1`);
    assert.ok(cover >= previousCover, `${name} ground cover goes backwards`);
    assert.ok(rain >= previousRain, `${name} rain density goes backwards`);
    previousCover = cover;
    previousRain = rain;
  }
  assert.equal(previousCover, 1, 'the highest tier should spend the full cover budget');
  assert.equal(previousRain, 1, 'the highest tier should spend the full rain budget');
});

test('every size class can be resolved', () => {
  const sizeClasses = config.values.size_classes?.value;
  assert.ok(Array.isArray(sizeClasses) && sizeClasses.length > 0, 'size_classes is empty');
  const ids = new Set<string>();
  for (const entry of sizeClasses as Array<Record<string, unknown>>) {
    const id = String(entry.id);
    assert.ok(id.length > 0, 'a size class has no id');
    ids.add(id);
    const multiplier = Number(entry.camera_max_distance_multiplier);
    assert.ok(multiplier >= 1, `${id} cannot frame further than the base class`);
  }
  assert.ok(ids.has('giant'), 'the giant size class is required for large organisms');
});
