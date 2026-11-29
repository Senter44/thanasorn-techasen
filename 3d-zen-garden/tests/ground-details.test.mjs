import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {addGroundDetails} from '../dist/scene-details.js';
import {isInsideJourneyStone} from '../dist/journey-route.mjs';

function build() {
  const scene = new THREE.Scene();
  addGroundDetails(scene);
  const [pebbles, leaves] = scene.children;
  return {pebbles, leaves};
}

function positions(mesh) {
  const matrix = new THREE.Matrix4();
  return Array.from({length: mesh.count}, (_, i) => {mesh.getMatrixAt(i, matrix); return new THREE.Vector3().setFromMatrixPosition(matrix);});
}

test('pebbles and leaves are capped at 70 and 30 and still populate the sand', () => {
  const {pebbles, leaves} = build();
  assert.ok(pebbles.isInstancedMesh && leaves.isInstancedMesh);
  assert.ok(pebbles.instanceMatrix.count <= 70, `pebble capacity ${pebbles.instanceMatrix.count}`);
  assert.ok(leaves.instanceMatrix.count <= 30, `leaf capacity ${leaves.instanceMatrix.count}`);
  assert.ok(pebbles.count > 40 && pebbles.count <= 70, `pebbles ${pebbles.count}`);
  assert.ok(leaves.count > 15 && leaves.count <= 30, `leaves ${leaves.count}`);
});

test('pebbles and leaves stay off the path stones', () => {
  const {pebbles, leaves} = build();
  for (const mesh of [pebbles, leaves]) {
    for (const p of positions(mesh)) assert.ok(!isInsideJourneyStone(p.x, p.z, .06), `${mesh.count} item at ${p.x},${p.z} sits on a stone`);
  }
});
