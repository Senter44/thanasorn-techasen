import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {faceBambooTowardCamera} from '../dist/bamboo-orientation.mjs';

function fixture() {
  const scene = new THREE.Scene();
  const fountain = new THREE.Group(); fountain.position.set(7, 0, -4.7); scene.add(fountain);
  const basin = new THREE.Mesh(); basin.position.set(-4.95, .23, 2.7); fountain.add(basin);
  const bamboo = new THREE.Group(); bamboo.position.set(-6.94, .13, 1.44);
  bamboo.rotation.x = Math.PI / 2; bamboo.scale.setScalar(.07); fountain.add(bamboo);
  const pivot = new THREE.Group(); pivot.position.set(42, 18, -28); bamboo.add(pivot);
  const spout = new THREE.Object3D(); spout.position.set(-17, 0, 0); pivot.add(spout);
  const feeder = new THREE.Object3D(); feeder.position.set(26.98, 18, -43.43); bamboo.add(feeder);
  scene.updateMatrixWorld(true);
  return {scene, fountain, basin, bamboo, pivot, spout, feeder};
}

test('a modest yaw shows more of the bamboo profile from the default camera', () => {
  const f = fixture();
  const center = f.basin.getWorldPosition(new THREE.Vector3());
  const points = [f.spout, f.feeder].map(o => o.getWorldPosition(new THREE.Vector3()));
  const pourOffset = faceBambooTowardCamera(f.bamboo, f.basin);
  const yaw = f.bamboo.userData.presentationYaw;
  assert.ok(yaw > .25 && yaw < .55, 'a small turn, not a complete rearrangement');
  const axis = new THREE.Vector3(0, 1, 0);
  [f.spout, f.feeder].forEach((o, i) => {
    const expected = points[i].clone().sub(center).applyAxisAngle(axis, yaw).add(center);
    assert.ok(o.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 1e-6);
  });
  assert.deepEqual(f.basin.getWorldPosition(new THREE.Vector3()).toArray(), center.toArray());
  assert.ok(pourOffset.distanceTo(new THREE.Vector3(-.12, 0, 0).applyAxisAngle(axis, yaw)) < 1e-6);
  const view = new THREE.Vector3(8.4 - center.x, 0, 13.1 - center.z).normalize();
  const barrelAxis = new THREE.Vector3(1, 0, 0).applyAxisAngle(axis, yaw);
  assert.ok(Math.abs(barrelAxis.dot(view)) < .06, 'side profile is close to perpendicular to the viewing direction');
  const before = f.spout.getWorldPosition(new THREE.Vector3());
  f.pivot.rotation.y = .6; f.scene.updateMatrixWorld(true);
  assert.ok(f.spout.getWorldPosition(new THREE.Vector3()).distanceTo(before) > .01, 'the tipping hinge still moves');
});

test('reapplying orientation does not accumulate rotation or move the stationary basin', () => {
  const f = fixture();
  faceBambooTowardCamera(f.bamboo, f.basin);
  const first = f.bamboo.matrixWorld.clone();
  faceBambooTowardCamera(f.bamboo, f.basin);
  first.elements.forEach((n, i) => assert.ok(Math.abs(n - f.bamboo.matrixWorld.elements[i]) < 1e-8));
  assert.deepEqual(f.basin.position.toArray(), [-4.95, .23, 2.7]);
  assert.equal(f.spout.parent, f.pivot);
  assert.equal(f.feeder.parent, f.bamboo);
});

test('orientation is wired after placement and pour drift follows the turned rig', () => {
  const source = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(source, /bamboo-orientation\.mjs\?v=1/);
  assert.ok(source.indexOf('faceBambooTowardCamera(bambooRoot,basin)') > source.indexOf('swapGardenStations(scene)'));
  assert.match(source, /mouth\.x\+pourOffset\.x,waterwayHeight\(mouth\.z\+pourOffset\.z\),mouth\.z\+pourOffset\.z/);
});
