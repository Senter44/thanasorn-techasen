import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as cameraPose from '../dist/camera-pose.mjs';
import {stationAnchors} from '../dist/station-layout.mjs';

const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');

function cameraAt(pose, aspect) {
  const camera = new THREE.PerspectiveCamera(40, aspect, .1, 150);
  camera.position.set(...pose.position);
  camera.lookAt(new THREE.Vector3(...pose.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

const ASPECTS = [1.51, 1.6, 1.78, 1.9, 2.02, 2.3];

test('desktop shows the whole garden: every marker, the pool and the pond, clear of the controls', () => {
  for (const aspect of ASPECTS) {
    const camera = cameraAt(cameraPose.defaultCameraPose(false), aspect);
    const at = (x, y, z) => new THREE.Vector3(x, y, z).project(camera);
    for (const [place, anchor] of Object.entries(stationAnchors)) {
      const p = at(...anchor);
      assert.ok(Math.abs(p.x) < .9 && p.y < .92 && p.y > -.6, `${place} marker at ${p.x.toFixed(2)},${p.y.toFixed(2)}, aspect ${aspect}`);
    }
    // The front of the shishi-odoshi pool and of the pond stay above the bottom control bar.
    assert.ok(at(-4.95, .14, 3.48).y > -.8, `pool front at aspect ${aspect}`);
    assert.ok(at(4, .06, 3.6).y > -.8, `pond front at aspect ${aspect}`);
  }
});

test('the garden fills the frame: front and back edges are out of view, sides too up to 1.6:1', () => {
  for (const aspect of ASPECTS) {
    const camera = cameraAt(cameraPose.defaultCameraPose(false), aspect);
    const at = (x, z) => new THREE.Vector3(x, 0, z).project(camera);
    assert.ok(at(0, 5).y < -1, `front edge at aspect ${aspect}`);
    assert.ok(at(0, -5).y > .85, `back edge sits at the very top at aspect ${aspect}`);
    if (aspect <= 1.6) {
      for (const z of [-2, 0, 2]) assert.ok(at(-8, z).x < -1 && at(8, z).x > 1, `sides at z ${z}, aspect ${aspect}`);
    }
  }
});

test('desktop looks at the garden from the front, like the illustrated garden', () => {
  const pose = cameraPose.defaultCameraPose(false);
  assert.deepEqual(pose, {position: [0, 10, 6.4], target: [0, -.2, .3], minDistance: 7, maxDistance: 32});
  const offset = new THREE.Vector3(...pose.position).sub(new THREE.Vector3(...pose.target));
  const tilt = Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) * 180 / Math.PI;
  assert.ok(tilt > 50 && tilt < 62, `tilted about 55 degrees, got ${tilt.toFixed(1)}`);
  assert.deepEqual(cameraPose.defaultCameraPose(true), {
    position: [0, 17.5, 12.5], target: [0, -.3, .3], minDistance: 12, maxDistance: 40,
  });
});

test('poses are fresh copies, so callers cannot corrupt later resets', () => {
  const first = cameraPose.defaultCameraPose(false);
  first.position[0] = 99;
  first.target[0] = 99;
  assert.equal(cameraPose.defaultCameraPose(false).position[0], 0);
  assert.equal(cameraPose.defaultCameraPose(false).target[0], 0);
});

test('the desktop pose is inside the orbit limits declared in scene.js', () => {
  const limit = name => Number(scene.match(new RegExp(`controls\\.${name}=(-?[\\d.]+);`))?.[1]);
  const limits = {
    minPolar: limit('minPolarAngle'), maxPolar: limit('maxPolarAngle'),
    minAzimuth: limit('minAzimuthAngle'), maxAzimuth: limit('maxAzimuthAngle'),
  };
  assert.deepEqual(limits, {minPolar: .34, maxPolar: 1.15, minAzimuth: -.6, maxAzimuth: 1.05});
  for (const narrow of [false, true]) {
    const pose = cameraPose.defaultCameraPose(narrow);
    const offset = new THREE.Vector3(...pose.position).sub(new THREE.Vector3(...pose.target));
    const spherical = new THREE.Spherical().setFromVector3(offset);
    assert.ok(spherical.phi >= limits.minPolar && spherical.phi <= limits.maxPolar, `polar ${spherical.phi}`);
    const azimuth = Math.atan2(offset.x, offset.z);
    assert.ok(azimuth >= limits.minAzimuth && azimuth <= limits.maxAzimuth, `azimuth ${azimuth}`);
    assert.ok(spherical.radius >= pose.minDistance && spherical.radius <= pose.maxDistance, `distance ${spherical.radius}`);
  }
});

test('scene.js resets through the shared pose and keeps the controls constructor literal', () => {
  assert.ok(scene.includes('const controls=new OrbitControls(camera,canvas);'));
  assert.match(scene, /from '\.\/camera-pose\.mjs\?v=2'/);
  const reset = scene.slice(scene.indexOf('function reset(){'), scene.indexOf('function resize(){'));
  assert.match(reset, /defaultCameraPose\(narrow\)/);
  assert.doesNotMatch(reset, /controls\.target\.set\(0,-\.3,0\)/, 'the target is no longer shared');
});
