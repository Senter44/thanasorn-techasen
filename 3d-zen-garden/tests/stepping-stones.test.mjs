import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {detailGardenSurfaces} from '../dist/scene-details.js';

const STONES = 'Journey_Honed_gray_stepping_stones';
const RELIEF = .061;
const EPSILON = 1e-4;
const dist = new URL('../dist/', import.meta.url);

const COMPONENTS = {
  5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4],
};

function readGlb() {
  const file = readFileSync(new URL('assets/garden.glb', dist));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  return {gltf, binary: file.subarray(20 + jsonLength + 8)};
}

function readAccessor({gltf, binary}, index) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const [Type, size] = COMPONENTS[accessor.componentType];
  const width = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4}[accessor.type];
  const stride = view.byteStride || size * width;
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const out = new Array(accessor.count * width);
  const reader = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const method = {Float32Array: 'getFloat32', Uint32Array: 'getUint32', Uint16Array: 'getUint16', Uint8Array: 'getUint8', Int16Array: 'getInt16', Int8Array: 'getInt8'}[Type.name];
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < width; c++) out[i * width + c] = reader[method](start + i * stride + c * size, true);
  }
  return out;
}

function shippedGeometry(name) {
  const glb = readGlb();
  const node = glb.gltf.nodes.find(candidate => candidate.name === name);
  assert.ok(node, `${name} must exist in the shipped model`);
  const primitive = glb.gltf.meshes[node.mesh].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(readAccessor(glb, primitive.attributes.POSITION), 3));
  if (primitive.indices !== undefined) geometry.setIndex(readAccessor(glb, primitive.indices));
  return geometry;
}

const triangleCount = geometry => (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;

function stubDocument() {
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
        putImageData() {},
      }),
    }),
  };
}

function weatheredGarden(extraNames = []) {
  const group = new THREE.Group();
  const stones = new THREE.Mesh(shippedGeometry(STONES), new THREE.MeshStandardMaterial({name: 'Honed gray stepping stones'}));
  stones.name = STONES;
  group.add(stones);
  for (const name of extraNames) {
    const mesh = new THREE.Mesh(shippedGeometry(name), new THREE.MeshStandardMaterial({name: 'Weathered basalt'}));
    mesh.name = name;
    group.add(mesh);
  }
  const before = new Map(group.children.map(mesh => [mesh.name, triangleCount(mesh.geometry)]));
  const sourceBox = new THREE.Box3().setFromBufferAttribute(stones.geometry.getAttribute('position'));
  stubDocument();
  try {
    detailGardenSurfaces(group);
  } finally {
    delete globalThis.document;
  }
  return {group, stones, before, sourceBox};
}

test('the shipped model still contains the stepping-stone node that the runtime weathers, and it is rebuilt at 16x triangles', () => {
  const {stones, before} = weatheredGarden();

  assert.equal(before.get(STONES), 720);
  assert.equal(triangleCount(stones.geometry), 11520);
});

test('weathered stones are watertight: every edge is shared by exactly two triangles', () => {
  const {stones} = weatheredGarden();
  const index = stones.geometry.index.array;
  const edges = new Map();
  for (let i = 0; i < index.length; i += 3) {
    for (const [a, b] of [[index[i], index[i + 1]], [index[i + 1], index[i + 2]], [index[i + 2], index[i]]]) {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }

  const bad = [...edges.values()].filter(count => count !== 2);
  assert.equal(bad.length, 0, `${bad.length} of ${edges.size} edges are not shared by exactly two triangles`);
});

test('displacement is sized per stone, not to the whole merged path', () => {
  const {stones, sourceBox} = weatheredGarden();
  const result = new THREE.Box3().setFromBufferAttribute(stones.geometry.getAttribute('position'));
  const limit = sourceBox.clone().expandByScalar(RELIEF + EPSILON);

  assert.ok(limit.containsBox(result), `${JSON.stringify(result)} exceeds ${JSON.stringify(limit)}`);
});

test('weathering actually moves the stone surface', () => {
  const key = (array, i) => [array[i], array[i + 1], array[i + 2]].map(value => value.toFixed(4)).join();
  const source = shippedGeometry(STONES).getAttribute('position').array;
  const sourcePoints = new Set();
  for (let i = 0; i < source.length; i += 3) sourcePoints.add(key(source, i));

  const result = weatheredGarden().stones.geometry.getAttribute('position').array;
  let unmoved = 0;
  for (let i = 0; i < result.length; i += 3) if (sourcePoints.has(key(result, i))) unmoved++;

  // With no displacement, all 378 source points would still sit exactly where they started.
  assert.equal(sourcePoints.size, 378);
  assert.ok(unmoved < sourcePoints.size / 10, `${unmoved} of ${sourcePoints.size} source points did not move`);
});

test('weathering is deterministic', () => {
  const first = weatheredGarden().stones.geometry.getAttribute('position').array;
  const second = weatheredGarden().stones.geometry.getAttribute('position').array;

  assert.deepEqual(Array.from(first), Array.from(second));
});

test('the stones keep their procedural surface and gain no photo normal map', () => {
  const {stones} = weatheredGarden();
  const count = stones.geometry.getAttribute('position').count;

  assert.ok(stones.material.map instanceof THREE.CanvasTexture);
  assert.ok(stones.geometry.getAttribute('uv'));
  assert.equal(stones.geometry.getAttribute('uv').count, count);
  assert.equal(stones.material.normalMap, null);
});

test('only the stepping stones are rebuilt', () => {
  const others = ['Pond_Weathered_basalt_00', 'ProjectsStandingStone_01'];
  const {group, before} = weatheredGarden(others);

  for (const name of others) {
    assert.ok(before.get(name) > 0, name);
    assert.equal(triangleCount(group.getObjectByName(name).geometry), before.get(name), name);
  }
});

test('the page no longer references the unused photo stage', () => {
  assert.equal(existsSync(new URL('photo-materials.js', dist)), false);
  const files = readdirSync(dist).filter(name => /\.(js|mjs|css)$/.test(name)).concat('index.html');
  for (const name of files) {
    const text = readFileSync(new URL(name, dist), 'utf8');
    for (const word of ['photo-materials', 'applyPhotographicStone', 'rock_01', 'mossy_rock']) {
      assert.ok(!text.includes(word), `${name} still mentions ${word}`);
    }
  }
});
