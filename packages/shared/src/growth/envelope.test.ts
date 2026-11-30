import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clampGrowthDirectionByGene,
  directionInsideEnvelope,
  growthEnvelopeFor,
  NODE_GROWTH_CONSTRAINTS,
  type NodeType,
} from './index.ts';

const types = Object.keys(NODE_GROWTH_CONSTRAINTS) as NodeType[];

describe('T60 growth envelope', () => {
  it('derives a legal band and a positive span for every node type', () => {
    for (const type of types) {
      const envelope = growthEnvelopeFor(type);
      assert.ok(envelope.bands.length > 0, type);
      assert.ok(envelope.spanDeg > 0, type);
      for (const band of envelope.bands) {
        assert.ok(band.lowY <= band.highY, type);
        assert.ok(band.lowY >= envelope.constraints.minY - 1e-9, type);
        assert.ok(band.highY <= envelope.constraints.maxY + 1e-9, type);
      }
    }
  });

  it('contains the same direction the authoritative clamp returns', () => {
    const directions = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0.4, y: 0.7, z: -0.5 },
      { x: -0.6, y: -0.3, z: 0.4 },
      { x: 0.9, y: -0.8, z: 0.2 },
    ];
    for (const type of types) {
      for (const input of directions) {
        const clamped = clampGrowthDirectionByGene(type, input);
        assert.ok(
          directionInsideEnvelope(type, clamped),
          `${type} clamp returned a direction outside its envelope: ${JSON.stringify(clamped)}`,
        );
      }
    }
  });
});
