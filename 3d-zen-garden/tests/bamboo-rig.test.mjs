import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as orientation from '../dist/bamboo-orientation.mjs';
import {scaleBambooAboutAxle, FOUNTAIN_SCALE, FOUNTAIN_LIFT} from '../dist/bamboo-orientation.mjs';
import {isInWaterway} from '../dist/connected-waterway.mjs';
import {fountainCycle} from '../dist/garden-math.mjs';

const glb = readFileSync(new URL('../dist/bamboo-3d/bamboo.glb', import.meta.url));
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const sceneSource = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
const POSTS = ['Upright_bamboo_support', 'Upright_bamboo_support001', 'Feeder_support'];
// World sizes were first measured at the original .07 rig scale; they shrink with the rig.
const SIZE = FOUNTAIN_SCALE / .07;

// Rebuild the loaded GLB (real node transforms and real accessor extents) and
// then repeat the scene.js setup step by step.
function loadedBambooScene() {
  const root = new THREE.Group();
  for (const node of gltf.nodes) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({metalness: 1, roughness: 1}));
    mesh.name = THREE.PropertyBinding.sanitizeNodeName(node.name);
    const accessor = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
    const box = new THREE.Box3(new THREE.Vector3(...accessor.min), new THREE.Vector3(...accessor.max));
    const size = box.getSize(new THREE.Vector3());
    mesh.geometry = new THREE.BoxGeometry(size.x, size.y, size.z)
      .translate(...box.getCenter(new THREE.Vector3()).toArray());
    if (node.translation) mesh.position.set(...node.translation);
    if (node.rotation) mesh.quaternion.set(...node.rotation);
    if (node.scale) mesh.scale.set(...node.scale);
    root.add(mesh);
  }
  return root;
}

function rig({settle = true} = {}) {
  const bambooRoot = loadedBambooScene();
  const scene = new THREE.Scene();
  // The About fountain stays at its authored spot on the moss lawn (station 03).
  const fountain = new THREE.Group(); scene.add(fountain);
  const bamboo = bambooRoot.getObjectByName('Bamboo');
  const pivot = new THREE.Group(); pivot.position.set(42, 18, -28); bambooRoot.add(pivot);
  pivot.add(bamboo); scaleBambooAboutAxle(bamboo); bamboo.quaternion.identity();
  bambooRoot.rotation.x = Math.PI / 2;
  bambooRoot.scale.setScalar(FOUNTAIN_SCALE);
  bambooRoot.position.set(-4 - 42 * FOUNTAIN_SCALE, FOUNTAIN_LIFT, 2.7 - 18 * FOUNTAIN_SCALE);
  fountain.add(bambooRoot);
  const outlet = new THREE.Object3D(); outlet.position.set(-3.4425, 0, 4.05); bamboo.add(outlet);
  const stoneMaterial = new THREE.MeshStandardMaterial({color: 0x68796a, roughness: .95});
  const basin = new THREE.Mesh(new THREE.TorusGeometry(.92, .18, 12, 48), stoneMaterial);
  basin.rotation.x = Math.PI / 2; basin.position.set(-4.95, .23, 2.7); fountain.add(basin);
  scene.updateMatrixWorld(true);
  const pourOffset = orientation.faceBambooTowardCamera(bambooRoot, basin);
  if (settle) orientation.settleBambooRig(bambooRoot, stoneMaterial);
  scene.updateMatrixWorld(true);
  return {scene, bambooRoot, bamboo, pivot, outlet, basin, stoneMaterial, pourOffset};
}

const worldBox = object => new THREE.Box3().setFromObject(object, true);

test('the rig is built from the real GLB nodes with runtime names', () => {
  const f = rig({settle: false});
  for (const name of [...POSTS, 'Return_stop_stone', 'Bamboo']) assert.ok(f.bambooRoot.getObjectByName(name), name);
});

test('no post base stands in the pond or its waterway', () => {
  const f = rig();
  for (const name of POSTS) {
    const box = worldBox(f.bambooRoot.getObjectByName(name));
    // The bottom end cap of each post is the four low corners of its world box;
    // the posts are vertical after the root turn, so these bound the base.
    const base = [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]];
    const centre = [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2];
    for (const [x, z] of [...base, centre]) assert.equal(isInWaterway(x, z), false, `${name} base at ${x.toFixed(2)},${z.toFixed(2)}`);
  }
});

test('every post reaches the ground and keeps its top', () => {
  const before = rig({settle: false});
  const after = rig();
  for (const name of POSTS) {
    const old = worldBox(before.bambooRoot.getObjectByName(name));
    const now = worldBox(after.bambooRoot.getObjectByName(name));
    assert.ok(old.min.y > .2 * SIZE, `${name} floats before settling (${old.min.y.toFixed(3)})`);
    assert.ok(now.min.y <= .005 && now.min.y >= -.05, `${name} bottom ${now.min.y.toFixed(4)} should be at the ground`);
    assert.ok(Math.abs(now.max.y - old.max.y) < 1e-3, `${name} top is unchanged (planner values are rounded)`);
  }
});

test('planner values: uprights 1.148 / -13.93, feeder post 1.081 / -22.18', () => {
  const f = rig();
  for (const name of POSTS.slice(0, 2)) {
    const post = f.bambooRoot.getObjectByName(name);
    assert.ok(Math.abs(post.scale.y - 1.148) < 1e-9 && Math.abs(post.position.z + 13.93) < 1e-9, name);
  }
  const feeder = f.bambooRoot.getObjectByName('Feeder_support');
  assert.ok(Math.abs(feeder.scale.y - 1.081) < 1e-9 && Math.abs(feeder.position.z + 22.18) < 1e-9);
  for (const name of POSTS) assert.ok(Math.abs(worldBox(f.bambooRoot.getObjectByName(name)).min.y + .02) < .005, name);
});

test('the tipped mouth lands its pour in water', () => {
  const f = rig();
  const tipped = fountainCycle(11.5);
  assert.equal(tipped.pouring, true);
  f.pivot.rotation.y = tipped.angle;
  f.scene.updateMatrixWorld(true);
  const mouth = f.outlet.getWorldPosition(new THREE.Vector3());
  assert.equal(isInWaterway(mouth.x + f.pourOffset.x, mouth.z + f.pourOffset.z), true,
    `pour lands at ${(mouth.x + f.pourOffset.x).toFixed(2)},${(mouth.z + f.pourOffset.z).toFixed(2)}`);
});

test('the stop stone is matte, sits on the ground, and stands on dry sand', () => {
  const f = rig({settle: false});
  const unsettled = f.bambooRoot.getObjectByName('Return_stop_stone');
  assert.equal(unsettled.material.metalness, 1, 'glTF default metallic is what makes it shiny');
  const g = rig();
  const stone = g.bambooRoot.getObjectByName('Return_stop_stone');
  assert.equal(stone.material.metalness, 0);
  assert.ok(stone.material.roughness >= .9);
  assert.equal(stone.scale.z, 5);
  const box = worldBox(stone);
  assert.ok(Math.abs(box.min.y) < .02, `bottom ${box.min.y}`);
  assert.ok(Math.abs(box.getSize(new THREE.Vector3()).y - .7 * SIZE) < .02, `about ${(.7 * SIZE).toFixed(2)} tall`);
  const centre = box.getCenter(new THREE.Vector3());
  for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z], [centre.x, centre.z]]) {
    assert.equal(isInWaterway(x, z), false, `stone footprint at ${x.toFixed(2)},${z.toFixed(2)}`);
  }
});

test('settling only touches child nodes and is idempotent', () => {
  const f = rig();
  const rootMatrix = f.bambooRoot.matrixWorld.clone();
  const snapshot = () => [...POSTS, 'Return_stop_stone'].map(name => {
    const o = f.bambooRoot.getObjectByName(name);
    return [...o.position.toArray(), ...o.scale.toArray(), ...o.quaternion.toArray()];
  });
  const first = snapshot();
  orientation.settleBambooRig(f.bambooRoot, f.stoneMaterial);
  orientation.settleBambooRig(f.bambooRoot, f.stoneMaterial);
  f.scene.updateMatrixWorld(true);
  snapshot().flat().forEach((n, i) => assert.ok(Math.abs(n - first.flat()[i]) < 1e-9));
  rootMatrix.elements.forEach((n, i) => assert.ok(Math.abs(n - f.bambooRoot.matrixWorld.elements[i]) < 1e-12));
  assert.equal(f.bambooRoot.getObjectByName('Return_stop_stone').material, f.stoneMaterial);
});

test('settling is tolerant of a rig that lacks the optional nodes', () => {
  assert.doesNotThrow(() => orientation.settleBambooRig(new THREE.Group(), new THREE.MeshStandardMaterial()));
});

test('scene.js settles the rig after facing the camera and before the particle water', () => {
  assert.match(sceneSource, /bamboo-orientation\.mjs\?v=4/);
  assert.match(sceneSource, /settleBambooRig\(bambooRoot,stoneMaterial\)/);
  const face = sceneSource.indexOf('faceBambooTowardCamera(bambooRoot,basin)');
  const settle = sceneSource.indexOf('settleBambooRig(bambooRoot,stoneMaterial)');
  assert.ok(face > 0 && settle > face);
  assert.ok(settle < sceneSource.indexOf('createParticleWater({'));
  assert.ok(sceneSource.indexOf('const stoneMaterial=') < settle);
});
