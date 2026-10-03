import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {replaceProjectStones} from '../dist/project-stones.mjs';
import {pickDestination} from '../dist/garden-math.mjs';

// Read the shipped mesh positions and transforms, including Blender's merged
// island/cap mesh, without needing a browser or loading any model textures.
function projectFixture() {
  const file = readFileSync(new URL('../dist/assets/garden.glb', import.meta.url));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const binaryOffset = 28 + jsonLength;
  function attribute(index) {
    const accessor = gltf.accessors[index];
    const view = gltf.bufferViews[accessor.bufferView];
    const size = accessor.type === 'VEC3' ? 3 : 1;
    const Type = {5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}[accessor.componentType];
    assert.ok(Type);
    assert.ok(!view.byteStride);
    const offset = binaryOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const bytes = file.subarray(offset, offset + accessor.count * size * Type.BYTES_PER_ELEMENT);
    return new THREE.BufferAttribute(new Type(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), size);
  }
  const root = new THREE.Group();
  for (const node of gltf.nodes.filter(node => node.name.startsWith('Projects') && Number.isInteger(node.mesh))) {
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', attribute(primitive.attributes.POSITION));
      if (primitive.indices !== undefined) geometry.setIndex(attribute(primitive.indices));
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
      mesh.name = node.name;
      if (node.translation) mesh.position.fromArray(node.translation);
      if (node.rotation) mesh.quaternion.fromArray(node.rotation);
      if (node.scale) mesh.scale.fromArray(node.scale);
      root.add(mesh);
    }
  }
  return root;
}

test('station 01 replaces all original boulders and raised moss caps, including merged meshes', () => {
  const root = projectFixture();
  assert.ok(root.getObjectByName('Projects_Weathered_basalt_00'));
  const raking = root.getObjectByName('Projects_Fine_warm_sand_ridges');
  const island = root.getObjectByName('Projects_Velvet_moss_01');
  const before = island.geometry.index.count;
  const otherStation = new THREE.Group();
  otherStation.name = 'Pavilion';
  root.add(otherStation);
  replaceProjectStones(root);
  assert.equal(root.getObjectByName('Projects_Weathered_basalt_00'), undefined);
  assert.equal(root.getObjectByName('Projects_Velvet_moss_00'), undefined);
  assert.equal(root.getObjectByName('ProjectsStandingStone_01'), undefined);
  assert.equal(root.getObjectByName('ProjectsMossCap_02'), undefined);
  assert.equal(root.getObjectByName('Pavilion'), otherStation);
  assert.equal(root.getObjectByName(raking.name), raking);
  assert.equal(root.getObjectByName(island.name), island);
  assert.ok(island.geometry.index.count > 0 && island.geometry.index.count < before);
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  for (const index of island.geometry.index.array) {
    point.fromBufferAttribute(island.geometry.attributes.position, index).applyMatrix4(island.matrixWorld);
    assert.ok(point.y < .2, 'the original ground-level moss stays; elevated caps are removed');
  }
});

test('five natural stones taper upward and touch without floating or deep intersections', () => {
  const root = new THREE.Group();
  const stack = replaceProjectStones(root);
  assert.equal(stack.children.length, 5);
  root.updateMatrixWorld(true);
  let previous;
  for (const stone of stack.children) {
    const bounds = new THREE.Box3().setFromObject(stone);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(size.x > size.y * 2, 'stones are flat pebbles, not upright boulders');
    if (previous) {
      assert.ok(size.x < previous.size.x, 'the stack tapers toward the top');
      const gap = bounds.min.y - previous.bounds.max.y;
      assert.ok(gap <= .002 && gap >= -.025, `contact gap: ${gap}`);
    }
    previous = {bounds, size};
  }
  const bounds = new THREE.Box3().setFromObject(stack);
  assert.ok(bounds.min.y >= .08 && bounds.min.y <= .15);
  assert.ok(bounds.max.y > 2 && bounds.max.y < 2.6);
  assert.ok(bounds.min.x > 1.8 && bounds.max.x < 4.2);
  assert.ok(bounds.min.z > -3 && bounds.max.z < -1);
});

test('each stone has textured geometry, casts shadows, and can select Selected work', () => {
  const stack = replaceProjectStones(new THREE.Group());
  stack.updateMatrixWorld(true);
  for (const stone of stack.children) {
    assert.equal(pickDestination(stone.name), 'projects');
    assert.equal(stone.castShadow, true);
    assert.equal(stone.receiveShadow, true);
    assert.ok(stone.geometry.attributes.uv.count > 500);
    assert.ok(stone.geometry.index.count / 3 < 3000);
    assert.ok([...stone.geometry.attributes.position.array].every(Number.isFinite));
    const center = new THREE.Box3().setFromObject(stone).getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(center.clone().add(new THREE.Vector3(0, 0, 5)), new THREE.Vector3(0, 0, -1));
    assert.ok(ray.intersectObject(stone).length > 0);
  }
  assert.ok(new Set(stack.children.map(stone => stone.material.color.getHex())).size >= 3);
});

test('installing the stone stack twice reuses it without adding duplicate geometry', () => {
  const root = projectFixture();
  const first = replaceProjectStones(root);
  assert.equal(replaceProjectStones(root), first);
  assert.equal(root.children.filter(child => child === first).length, 1);
});

test('stack stone tones fit the garden with muted sage and warm sand colors', () => {
  const stack = replaceProjectStones(new THREE.Group());
  stack.children.forEach((stone, index) => {
    const rgb = stone.material.color.clone().convertLinearToSRGB();
    assert.ok(Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b) < .14, 'subdued colors replace saturated pink and gold');
    assert.ok(Math.min(rgb.r, rgb.g, rgb.b) > .6, 'the stone albedo stays readable under the garden lighting');
    if (index % 2 === 0) {
      assert.ok(rgb.g > rgb.r && rgb.g > rgb.b, 'granite receives a soft sage undertone');
    } else {
      assert.ok(rgb.r >= rgb.g && rgb.g > rgb.b, 'sandstone retains a subtle warm sand undertone');
    }
  });
});

test('the fallback has one shared, bright mineral-grain map that preserves its muted colors', () => {
  const stack = replaceProjectStones(new THREE.Group());
  const map = stack.children[0].material.map;
  assert.ok(map?.isDataTexture, 'grain must be available even without external photographs');
  assert.equal(map.colorSpace, THREE.SRGBColorSpace);
  assert.ok(stack.children.every(stone => stone.material.map === map));
  const pixels = map.image.data;
  let total = 0, low = 255, high = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i], pixels[i + 1]);
    assert.equal(pixels[i], pixels[i + 2]);
    assert.equal(pixels[i + 3], 255);
    total += pixels[i];
    low = Math.min(low, pixels[i]);
    high = Math.max(high, pixels[i]);
  }
  assert.ok(total / (pixels.length / 4) > 205, 'the map must not darken the muted base colors');
  assert.ok(low < 100 && high > 245, 'fine dark grains and pale quartz flecks stay visible');
});

test('station 01 is replaced before materials and raycast registration; returning visitors get new code', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  const photo = readFileSync(new URL('../dist/photo-materials.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const replacement = scene.indexOf('replaceProjectStones(garden.scene)');
  assert.ok(replacement > scene.indexOf('detailGardenSurfaces(garden.scene)'));
  assert.ok(replacement < scene.indexOf('applyPhotographicStone(garden.scene)'));
  assert.ok(replacement < scene.indexOf('selectable.push(object)'));
  assert.match(photo, /ProjectsStackStone/);
  assert.match(photo, /if\s*\(!stackStone\)\s*material\.map = texture\.color/);
  assert.match(scene, /photo-materials\.js\?v=3/);
  assert.match(scene, /project-stones\.mjs\?v=3/);
  assert.match(main, /scene\.js\?v=14/);
  assert.match(html, /main\.js\?v=three-23/);
});
