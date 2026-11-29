import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as cameraPose from '../dist/camera-pose.mjs';

const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');

// GardenEarthBase in tools/generate-garden.py: 16 x 10 slab, corner radius 1.2, bottom -.77, top -.18.
function platformCorners() {
  const points = [];
  for (const [cx, cz, start] of [[6.8, 3.8, 0], [-6.8, 3.8, 90], [-6.8, -3.8, 180], [6.8, -3.8, 270]]) {
    for (let step = 0; step <= 8; step++) {
      const angle = (start + step * 90 / 8) * Math.PI / 180;
      points.push([cx + 1.2 * Math.cos(angle), cz + 1.2 * Math.sin(angle)]);
    }
  }
  return points;
}

function cameraAt(pose, aspect) {
  const camera = new THREE.PerspectiveCamera(40, aspect, .1, 150);
  camera.position.set(...pose.position);
  camera.lookAt(new THREE.Vector3(...pose.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

test('every rounded platform corner stays inside the desktop frame from aspect 1.51 to 2.02', () => {
  const pose = cameraPose.defaultCameraPose(false);
  for (const aspect of [1.51, 1.6, 1.78, 1.9, 2.02]) {
    const camera = cameraAt(pose, aspect);
    for (const y of [0, -.77]) {
      for (const [x, z] of platformCorners()) {
        const ndc = new THREE.Vector3(x, y, z).project(camera);
        assert.ok(Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1,
          `corner ${x.toFixed(2)},${y},${z.toFixed(2)} at aspect ${aspect} projects to ${ndc.x.toFixed(3)},${ndc.y.toFixed(3)}`);
        assert.ok(ndc.z > -1 && ndc.z < 1, 'inside the near/far planes');
      }
    }
  }
});

test('desktop pose has the specified values and the narrow pose is exactly today\'s', () => {
  assert.deepEqual(cameraPose.defaultCameraPose(false), {
    position: [8.9, 10.05, 13.9], target: [.12, -.65, .2], minDistance: 14, maxDistance: 36,
  });
  assert.deepEqual(cameraPose.defaultCameraPose(true), {
    position: [13, 18, 22.5], target: [0, -.3, 0], minDistance: 23, maxDistance: 45,
  });
});

test('poses are fresh copies, so callers cannot corrupt later resets', () => {
  const first = cameraPose.defaultCameraPose(false);
  first.position[0] = 99;
  assert.equal(cameraPose.defaultCameraPose(false).position[0], 8.9);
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
  assert.match(scene, /from '\.\/camera-pose\.mjs\?v=1'/);
  const reset = scene.slice(scene.indexOf('function reset(){'), scene.indexOf('function resize(){'));
  assert.match(reset, /defaultCameraPose\(narrow\)/);
  assert.doesNotMatch(reset, /controls\.target\.set\(0,-\.3,0\)/, 'the target is no longer shared');
});
