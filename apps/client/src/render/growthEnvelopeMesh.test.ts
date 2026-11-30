import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { rebuildGrowthEnvelope } from './growthEnvelopeMesh.ts';

const style = {
  opacity: 0.2,
  edgeOpacity: 0.5,
  arcSegments: 16,
  lineWidth: 0.01,
};

describe('the growth envelope mesh', () => {
  it('draws the legal bands for a node type', () => {
    const group = new THREE.Group();
    rebuildGrowthEnvelope(group, { nodeType: 'stem', radius: 0.55, ...style });
    assert.ok(group.children.length > 0, 'stem has at least one legal band');
    for (const child of group.children) {
      assert.equal(child.renderOrder, 995);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      assert.equal(material.transparent, true);
      assert.equal(material.depthTest, false);
    }
  });

  it('reuses its geometry until the shape inputs change', () => {
    const group = new THREE.Group();
    rebuildGrowthEnvelope(group, { nodeType: 'stem', radius: 0.55, ...style });
    const first = group.children[0];
    rebuildGrowthEnvelope(group, { nodeType: 'stem', radius: 0.55, ...style });
    assert.equal(group.children[0], first);
    rebuildGrowthEnvelope(group, { nodeType: 'stem', radius: 0.7, ...style });
    assert.notEqual(group.children[0], first);
  });

  it('a narrower type draws no wider than its radius allows', () => {
    const group = new THREE.Group();
    rebuildGrowthEnvelope(group, { nodeType: 'seed', radius: 0.8, ...style });
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(size.x <= 1.61, `x extent ${size.x} stays inside the envelope radius`);
    assert.ok(size.z <= 1.61, `z extent ${size.z} stays inside the envelope radius`);
  });
});
