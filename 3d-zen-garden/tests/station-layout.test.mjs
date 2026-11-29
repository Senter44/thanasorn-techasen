import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {stationAnchors, relocateStationPoint, swapGardenStations} from '../dist/station-layout.mjs?v=3';
import {gardenGroundcoverPlan} from '../dist/detail-layout.mjs';
import {pickDestination} from '../dist/garden-math.mjs';

const world = object => object.getWorldPosition(new THREE.Vector3()).toArray();
const close = (actual, expected) => actual.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) < 1e-5, `${actual} != ${expected}`));

test('station 01 and 03 anchors exchange sides while the other stations stay put', () => {
  assert.deepEqual(stationAnchors.projects, [-4, 2.75, 2.7]);
  assert.deepEqual(stationAnchors.about, [3, 2.3, -2]);
  assert.deepEqual(stationAnchors.experience, [-.2, .25, 1.75], 'station 02 sits on the fifth stone of the route');
  assert.deepEqual(stationAnchors.toolkit, [-4, 2.2, -2]);
  assert.deepEqual(stationAnchors.contact, [4.55, .35, 2.6], '05 follows the narrowed oval shoreline');
});

test('station landscaping moves by the same offset without losing its variation', () => {
  assert.deepEqual(relocateStationPoint('projects', {x: 3, z: -2, variation: .4}), {x: -4, z: 2.7, variation: .4});
  assert.deepEqual(relocateStationPoint('about', {x: -4, z: 2.7}), {x: 3, z: -2});
  assert.deepEqual(relocateStationPoint('contact', {x: 4, z: 2.5}), {x: 4, z: 2.5});
  const plan = gardenGroundcoverPlan();
  assert.ok(plan.projects.every(p => p.x < -2 && p.z > 1));
  assert.ok(plan.about.every(p => p.x > 1 && p.z < 0));
});

test('all shipped station nodes move exactly once, including separate moss and sand meshes', () => {
  const file = readFileSync(new URL('../dist/assets/garden.glb', import.meta.url));
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  // Use the real model hierarchy: some station meshes are outside their named group.
  const nodes = gltf.nodes.map(node => {
    const object = new THREE.Group();
    object.name = node.name;
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    return object;
  });
  gltf.nodes.forEach((node, i) => node.children?.forEach(child => nodes[i].add(nodes[child])));
  const scene = new THREE.Scene();
  gltf.scenes[gltf.scene ?? 0].nodes.forEach(i => scene.add(nodes[i]));
  const before = nodes.map(world);
  swapGardenStations(scene);
  for (const [i, node] of nodes.entries()) {
    const offset = node.name.startsWith('Projects') ? [-7, 0, 4.7] : node.name === 'BambooMossClearing' ? [7, 0, -4.7] : [0, 0, 0];
    close(world(node), before[i].map((value, axis) => value + offset[axis]));
  }
  const after = nodes.map(world);
  swapGardenStations(scene);
  nodes.forEach((node, i) => close(world(node), after[i]));
});

test('the bamboo, basin and ripples move together while fountain attachment points stay intact', () => {
  const scene = new THREE.Scene();
  const fountain = new THREE.Group(); fountain.name = 'AboutFountain'; scene.add(fountain);
  const bamboo = new THREE.Group(); bamboo.position.set(-6.94, .13, 1.44); bamboo.scale.setScalar(.07); bamboo.rotation.x = Math.PI / 2;
  const pivot = new THREE.Group(); pivot.position.set(42, 18, -28); bamboo.add(pivot);
  const outlet = new THREE.Object3D(); outlet.position.set(-3.44, 0, 4.05); pivot.add(outlet);
  const feeder = new THREE.Object3D(); feeder.position.set(26.98, 18, -43.43); bamboo.add(feeder);
  const basin = new THREE.Mesh(new THREE.TorusGeometry(), new THREE.MeshStandardMaterial());
  basin.position.set(-4.95, .23, 2.7); basin.userData.destination = 'about';
  const ring = new THREE.Mesh(); ring.position.set(-4.95, .212, 2.7);
  fountain.add(bamboo, basin, ring);
  const before = [basin, ring, outlet, feeder].map(world);
  swapGardenStations(scene);
  [basin, ring, outlet, feeder].forEach((node, i) => close(world(node), [before[i][0] + 7, before[i][1], before[i][2] - 4.7]));
  assert.equal(basin.userData.destination, 'about');
  assert.equal(outlet.parent, pivot);
  assert.equal(feeder.parent, bamboo);
  pivot.rotation.y = .5;
  assert.notDeepEqual(world(outlet), before[2], 'the spout can still animate');
});

test('focus planting and the stone stack relocate without changing click identities or other objects', () => {
  const scene = new THREE.Scene();
  const names = ['ProjectsBalancedStoneStack', 'Focus01_RockIsland', 'Focus03_BambooBasin', 'DetailedBambooThicket', 'CornerStoneLanterns', 'PondWater', 'GardenGreenSpaces'];
  const groups = names.map(name => {const group = new THREE.Group(); group.name = name; scene.add(group); return group;});
  const stackStone = new THREE.Mesh(); stackStone.name = 'ProjectsStackStone_00'; stackStone.userData.destination = 'projects';
  groups[0].position.set(3, .12, -2); groups[0].add(stackStone);
  swapGardenStations(scene);
  close(world(stackStone), [-4, .12, 2.7]);
  assert.equal(pickDestination(stackStone.name), 'projects');
  assert.equal(stackStone.userData.destination, 'projects');
  close(world(groups[1]), [-7, 0, 4.7]);
  for (const group of groups.slice(2, 4)) close(world(group), [7, 0, -4.7]);
  for (const group of groups.slice(4)) close(world(group), [0, 0, 0]);
});

test('relocation respects transformed parent coordinates and tolerates an empty scene', () => {
  const scene = new THREE.Scene();
  swapGardenStations(scene);
  assert.equal(scene.children.length, 0);
  const parent = new THREE.Group(); parent.position.set(1, 0, -1); parent.rotation.y = .3; parent.scale.setScalar(2); scene.add(parent);
  const child = new THREE.Group(); child.name = 'Focus01_RockIsland'; parent.add(child);
  const before = world(child);
  swapGardenStations(scene);
  close(world(child), [before[0] - 7, before[1], before[2] + 4.7]);
});

test('live scene moves fountain parts before animation and uses relocated label/focus anchors', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  const details = readFileSync(new URL('../dist/scene-details.js', import.meta.url), 'utf8');
  assert.match(scene, /station-layout\.mjs\?v=3/);
  assert.match(scene, /Object\.entries\(stationAnchors\)/);
  assert.match(scene, /fountain\.name\s*=\s*'AboutFountain'/);
  assert.match(scene, /fountain\.add\(bambooRoot\)/);
  assert.match(scene, /fountain\.add\(basin\)/);
  assert.match(scene, /fountain\.add\(basinWater\)/);
  assert.match(scene, /fountain\.add\(mesh\);rings\.push\(mesh\)/);
  assert.ok(scene.indexOf('swapGardenStations(scene)') > scene.indexOf('rings.push(mesh)'));
  assert.ok(scene.indexOf('swapGardenStations(scene)') < scene.indexOf('function updateStream'));
  assert.match(scene, /outlet\.getWorldPosition\(mouth\);feeder\.getWorldPosition\(start\)/);
  assert.match(details, /stationAnchors\.projects/);
  assert.match(details, /stationAnchors\.about/);
});
