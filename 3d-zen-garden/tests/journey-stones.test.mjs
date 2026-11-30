import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import * as details from '../dist/scene-details.js';
import {pickDestination} from '../dist/garden-math.mjs';

// A missing route module must fail each test, not the whole file at load time.
const loaded = await import('../dist/journey-route.mjs').then(module => module, loadError => ({loadError}));
const NAME = 'Journey_Honed_gray_stepping_stones';
const RELIEF = .061;
const EPSILON = 1e-4;
const TOP = .17, BOTTOM = -.06;
// Seven main-route stones and five on the branch to the rock island.
const STONE_COUNT = 12;
const VERTICES_PER_STONE = 240;

function shippedLikeGarden() {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({name: 'Honed gray stepping stones'});
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, .2, 3), material);
  mesh.name = NAME;
  // The Blender node carries its own transform; the replacement must not inherit it.
  mesh.position.set(-2.3, .055, -.12);
  mesh.quaternion.set(0, -.5810419, 0, .8138738);
  mesh.scale.set(1.2, 1, .9);
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({name: 'Weathered basalt'}));
  other.name = 'Pond_Weathered_basalt_00';
  group.add(mesh, other);
  return {group, mesh, material, other};
}

function stubDocument() {
  globalThis.document = {createElement: () => ({getContext: () => ({createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData() {}})})};
}

function detailed(group) {
  stubDocument();
  try {details.detailGardenSurfaces(group);} finally {delete globalThis.document;}
}

const triangles = geometry => (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
const inFootprint = (stone, x, z, slack = 1e-6) => {
  const dx = x - stone.x, dz = z - stone.z;
  const u = dx * Math.cos(stone.heading) + dz * Math.sin(stone.heading);
  const v = -dx * Math.sin(stone.heading) + dz * Math.cos(stone.heading);
  return (u / stone.along) ** 2 + (v / stone.across) ** 2 <= 1 + slack;
};
const replaced = () => {
  const fixture = shippedLikeGarden();
  const result = details.replaceJourneyStones(fixture.group);
  return {...fixture, result};
};

test('replacement keeps the mesh object, name and material, and resets the node transform', () => {
  const {mesh, material, group, result} = replaced();
  assert.equal(result, mesh);
  assert.equal(group.getObjectByName(NAME), mesh);
  assert.equal(mesh.name, NAME);
  assert.equal(mesh.material, material);
  assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
  assert.deepEqual(mesh.quaternion.toArray(), [0, 0, 0, 1]);
  assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);
  mesh.updateMatrix();
  assert.ok(mesh.matrix.equals(new THREE.Matrix4()));
});

test('the new geometry is 12 icosphere stones of 80 faces in world coordinates, inside their footprints', () => {
  assert.ok(!loaded.loadError, 'journey-route.mjs must exist');
  const {journeyStones} = loaded;
  const {mesh} = replaced();
  const position = mesh.geometry.getAttribute('position');
  assert.equal(triangles(mesh.geometry), STONE_COUNT * 80);
  assert.equal(position.count, STONE_COUNT * VERTICES_PER_STONE);
  // Vertices are laid out stone by stone, in route order.
  for (let i = 0; i < position.count; i++) {
    const k = Math.floor(i / VERTICES_PER_STONE);
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    assert.ok(inFootprint(journeyStones[k], x, z), `vertex ${i} leaves the footprint of stone ${k}`);
    assert.ok(y <= TOP + 1e-6 && y >= BOTTOM - 1e-6, `vertex ${i} at height ${y}`);
  }
  const box = new THREE.Box3().setFromBufferAttribute(position);
  assert.ok(box.max.y > TOP - .03, 'stone tops stay close to the shipped height');
  assert.ok(box.min.y < BOTTOM + .03, 'stones keep their buried underside');
});

test('stones keep some deterministic shape variation', () => {
  assert.ok(!loaded.loadError, 'journey-route.mjs must exist');
  const first = replaced().mesh.geometry.getAttribute('position').array;
  const second = replaced().mesh.geometry.getAttribute('position').array;
  assert.deepEqual(Array.from(first), Array.from(second));
  // Stones 0 and 1 share a size, so identical outlines would mean a plain copy.
  const outline = k => {
    const s = loaded.journeyStones[k];
    return Array.from({length: VERTICES_PER_STONE}, (_, i) => {
      const x = first[(k * VERTICES_PER_STONE + i) * 3] - s.x, z = first[(k * VERTICES_PER_STONE + i) * 3 + 2] - s.z;
      return +(x * Math.cos(s.heading) + z * Math.sin(s.heading)).toFixed(4);
    });
  };
  assert.notDeepEqual(outline(0), outline(1));
});

test('replacement is idempotent', () => {
  const {group, mesh} = replaced();
  const geometry = mesh.geometry;
  const copy = Array.from(geometry.getAttribute('position').array);
  const childCount = group.children.length;
  assert.equal(details.replaceJourneyStones(group), mesh);
  assert.equal(mesh.geometry, geometry);
  assert.deepEqual(Array.from(mesh.geometry.getAttribute('position').array), copy);
  assert.equal(group.children.length, childCount);
});

test('replacement does nothing when the mesh is missing', () => {
  const group = new THREE.Group();
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  other.name = 'Pond_Weathered_basalt_00';
  group.add(other);
  const before = Array.from(other.geometry.getAttribute('position').array);
  assert.ok(!details.replaceJourneyStones(group));
  assert.equal(group.children.length, 1);
  assert.deepEqual(Array.from(other.geometry.getAttribute('position').array), before);
  assert.deepEqual(other.position.toArray(), [0, 0, 0]);
});

test('other meshes are untouched', () => {
  const {other} = replaced();
  assert.equal(triangles(other.geometry), 12);
});

test('weathering the replacement gives 15,360 watertight triangles that stay within the relief bound', () => {
  const {group, mesh} = replaced();
  const sourceBox = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
  detailed(group);
  assert.equal(triangles(mesh.geometry), STONE_COUNT * 80 * 16);
  assert.equal(triangles(mesh.geometry), 15360);
  const index = mesh.geometry.index.array;
  const edges = new Map();
  for (let i = 0; i < index.length; i += 3) {
    for (const [a, b] of [[index[i], index[i + 1]], [index[i + 1], index[i + 2]], [index[i + 2], index[i]]]) {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  const bad = [...edges.values()].filter(count => count !== 2);
  assert.equal(bad.length, 0, `${bad.length} of ${edges.size} edges are not shared by exactly two triangles`);
  const result = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
  assert.ok(sourceBox.clone().expandByScalar(RELIEF + EPSILON).containsBox(result));
});

test('weathering the replacement is deterministic and actually moves the surface', () => {
  const run = () => {const {group, mesh} = replaced(); detailed(group); return Array.from(mesh.geometry.getAttribute('position').array);};
  const first = run();
  assert.deepEqual(first, run());
  const plain = replaced().mesh.geometry.getAttribute('position').array;
  const key = (array, i) => [array[i], array[i + 1], array[i + 2]].map(value => value.toFixed(4)).join();
  const originals = new Set();
  for (let i = 0; i < plain.length; i += 3) originals.add(key(plain, i));
  let unmoved = 0;
  for (let i = 0; i < first.length; i += 3) if (originals.has(key(first, i))) unmoved++;
  assert.equal(originals.size, STONE_COUNT * 42);
  assert.ok(unmoved < originals.size / 10, `${unmoved} of ${originals.size} corner points did not move`);
});

test('the replacement keeps the procedural stone surface, gains UVs, and still selects station 02', () => {
  const {group, mesh} = replaced();
  detailed(group);
  const count = mesh.geometry.getAttribute('position').count;
  assert.ok(mesh.material.map instanceof THREE.CanvasTexture);
  assert.equal(mesh.geometry.getAttribute('uv').count, count);
  assert.equal(mesh.material.normalMap, null);
  assert.equal(pickDestination(mesh.name), 'experience');
});

test('replaying the replacement after detailing leaves the weathered mesh alone', () => {
  const {group, mesh} = replaced();
  detailed(group);
  const geometry = mesh.geometry;
  details.replaceJourneyStones(group);
  assert.equal(mesh.geometry, geometry);
  assert.equal(triangles(geometry), 15360);
});
