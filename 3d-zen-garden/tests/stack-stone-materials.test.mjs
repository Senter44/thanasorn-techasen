import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {replaceProjectStones} from '../dist/project-stones.mjs';
import {applyStackStonePatterns} from '../dist/stack-stone-materials.mjs';

test('pink and gold stones use distinct reference patterns and matching surface relief', async () => {
  const root = new THREE.Group();
  const stack = replaceProjectStones(root);
  const oldGrain = stack.children[0].material.map;
  let grainDisposals = 0;
  oldGrain.addEventListener('dispose', () => grainDisposals++);
  const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  other.name = 'JourneySteppingStone_01';
  root.add(other);
  const requests = [];
  await applyStackStonePatterns(root, async url => {
    requests.push(url);
    const texture = new THREE.Texture();
    texture.name = url;
    return texture;
  });
  assert.equal(requests.length, 2);
  assert.match(requests[0], /rose_granite_albedo_v1\.jpg$/);
  assert.match(requests[1], /golden_sandstone_albedo_v1\.jpg$/);
  assert.equal(grainDisposals, 1, 'the replaced shared fallback texture is released once');
  stack.children.forEach((stone, index) => {
    const material = stone.material;
    const expected = index % 2 ? 'golden_sandstone' : 'rose_granite';
    assert.ok(material.map.name.includes(expected));
    assert.equal(material.color.getHex(), 0xffffff, 'do not double-tint the colored photograph');
    assert.equal(material.map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(material.bumpMap.colorSpace, THREE.NoColorSpace);
    assert.equal(material.bumpMap.source, material.map.source);
    assert.ok(material.bumpScale > 0 && material.bumpScale <= .04);
    assert.equal(material.normalMap, null, 'old unrelated gray-rock normals must not override the new pattern');
    assert.ok(material.map.repeat.x <= .65, 'coarse mineral patterns stay readable on small screen-space stones');
    assert.ok(material.map.repeat.y <= .8);
  });
  assert.equal(new Set(stack.children.map(stone => stone.material.map)).size, 2);
  assert.equal(new Set(stack.children.map(stone => stone.material.bumpMap)).size, 2);
  assert.equal(other.material.map, null, 'the other stations are untouched');
});

test('a missing pattern keeps the warm fallback and releases partially loaded textures', async () => {
  const root = new THREE.Group();
  const stack = replaceProjectStones(root);
  const before = stack.children.map(stone => ({color: stone.material.color.getHex(), map: stone.material.map}));
  const successful = new THREE.Texture();
  let disposals = 0;
  successful.addEventListener('dispose', () => disposals++);
  await assert.rejects(applyStackStonePatterns(root, async url => {
    if (url.includes('golden')) throw new Error('Missing golden texture');
    return successful;
  }), /Missing golden texture/);
  assert.equal(disposals, 1);
  stack.children.forEach((stone, index) => {
    assert.equal(stone.material.map, before[index].map);
    assert.equal(stone.material.color.getHex(), before[index].color);
  });
});

test('no pattern files are requested for a scene without station 01 stones', async () => {
  let requests = 0;
  await applyStackStonePatterns(new THREE.Group(), async () => { requests++; });
  assert.equal(requests, 0);
});

test('both pattern assets are local web-sized JPEGs and wired into the scene', () => {
  for (const name of ['rose_granite_albedo_v1.jpg', 'golden_sandstone_albedo_v1.jpg']) {
    const url = new URL(`../dist/assets/materials/${name}`, import.meta.url);
    const bytes = readFileSync(url);
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);
    assert.ok(statSync(url).size < 500_000);
  }
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(scene, /stack-stone-materials\.mjs\?v=1/);
  assert.match(scene, /await applyStackStonePatterns\(garden\.scene\)/);
  assert.ok(scene.indexOf('applyStackStonePatterns(garden.scene)') < scene.indexOf('selectable.push(object)'));
});
