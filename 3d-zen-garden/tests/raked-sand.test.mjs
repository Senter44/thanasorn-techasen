import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {stationAnchors} from '../dist/station-layout.mjs';

// A missing module must fail the tests that need it, not this whole file.
const raked = await import('../dist/raked-sand.mjs').then(module => module, loadError => ({loadError}));
const waterway = await import('../dist/connected-waterway.mjs');
const needModule = () => assert.ok(!raked.loadError, 'dist/raked-sand.mjs must exist and load');
const read = name => readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8');

function glbFixture() {
  const root = new THREE.Group();
  const add = (name, materialName, parent = root) => {
    const material = new THREE.MeshStandardMaterial(); material.name = materialName;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.name = name; parent.add(mesh);
    return mesh;
  };
  const nested = new THREE.Group(); root.add(nested);
  return {
    root,
    sand: add('GardenSand', 'Ivory limestone sand'),
    gardenRidges: add('Garden_Fine_warm_sand_ridges', 'Fine warm sand ridges'),
    projectsRidges: add('Projects_Fine_warm_sand_ridges', 'Fine warm sand ridges', nested),
    other: add('Projects_Velvet_moss_01', 'Velvet moss'),
  };
}

test('removeGlbRakeLines removes both real rake meshes, disposes them, and keeps the sand', () => {
  needModule();
  const f = glbFixture();
  const disposed = [];
  for (const mesh of [f.gardenRidges, f.projectsRidges, f.sand]) mesh.geometry.addEventListener('dispose', () => disposed.push(mesh.name));
  raked.removeGlbRakeLines(f.root);
  assert.equal(f.root.getObjectByName('Garden_Fine_warm_sand_ridges'), undefined);
  assert.equal(f.root.getObjectByName('Projects_Fine_warm_sand_ridges'), undefined);
  assert.equal(f.gardenRidges.parent, null, 'removed, not merely hidden');
  assert.equal(f.projectsRidges.parent, null);
  assert.equal(f.root.getObjectByName('GardenSand'), f.sand);
  assert.equal(f.root.getObjectByName('Projects_Velvet_moss_01'), f.other);
  assert.deepEqual(disposed.sort(), ['Garden_Fine_warm_sand_ridges', 'Projects_Fine_warm_sand_ridges']);
  assert.doesNotThrow(() => raked.removeGlbRakeLines(f.root), 'a second run finds nothing');
  assert.doesNotThrow(() => raked.removeGlbRakeLines(null));
});

test('removeGlbRakeLines matches by material, including material arrays', () => {
  needModule();
  const root = new THREE.Group();
  const odd = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), [Object.assign(new THREE.MeshStandardMaterial(), {name: 'Fine warm sand ridges'})]);
  odd.name = 'SomethingElse'; root.add(odd);
  raked.removeGlbRakeLines(root);
  assert.equal(odd.parent, null);
});

function stubShader() {
  return {
    uniforms: {},
    vertexShader: 'void main() {\n#include <begin_vertex>\n}',
    fragmentShader: 'void main() {\n#include <map_fragment>\n#include <opaque_fragment>\n}',
  };
}

test('applyRakedSand patches the GardenSand material with a distinct program key and keeps earlier hooks', () => {
  needModule();
  const f = glbFixture();
  let earlier = 0;
  f.sand.material.onBeforeCompile = () => {earlier++;};
  const before = f.sand.material.customProgramCacheKey();
  const other = f.other.material.onBeforeCompile;
  const result = raked.applyRakedSand(f.root);
  assert.equal(result, f.sand);
  const shader = stubShader();
  f.sand.material.onBeforeCompile(shader, {});
  assert.equal(earlier, 1, 'the previous onBeforeCompile still runs');
  assert.notEqual(f.sand.material.customProgramCacheKey(), before);
  assert.match(f.sand.material.customProgramCacheKey(), /raked-sand/);
  assert.equal(f.other.material.onBeforeCompile, other, 'only the sand is patched');
  const {vertexShader: vertex, fragmentShader: fragment} = shader;
  assert.match(vertex, /varying vec3 vRakePosition/);
  assert.match(vertex, /#include <begin_vertex>\s*\nvRakePosition=/);
  assert.match(fragment, /#include <map_fragment>\s*\n[\s\S]*diffuseColor\.rgb\*=1\.-RAKE_DEPTH\*rakeLine\*rakeFade/);
  assert.ok(fragment.includes('1.-smoothstep(.22,.5,fwidth(rake)/RAKE_PERIOD)'), 'fade uses fwidth of the continuous phase');
  assert.doesNotMatch(fragment, /fwidth\(\s*fract/);
  assert.doesNotMatch(fragment, /#extension/);
  assert.ok(fragment.includes('#include <opaque_fragment>'), 'unrelated chunks stay');
});

test('rake lines use the real pond ellipse and the ring centres', () => {
  needModule();
  const f = glbFixture();
  raked.applyRakedSand(f.root);
  const shader = stubShader();
  f.sand.material.onBeforeCompile(shader, {});
  const text = shader.fragmentShader;
  const ellipse = waterway.waterwayEllipse;
  assert.ok(ellipse, 'connected-waterway exports its ellipse');
  for (const value of [ellipse.center.x, ellipse.center.z, ellipse.radiusX, ellipse.radiusZ]) assert.ok(text.includes(String(value)), `pond constant ${value}`);
  assert.ok(text.includes(String(Math.cos(ellipse.rotation))) && text.includes(String(Math.sin(ellipse.rotation))));
  const glslNumber = n => (Number.isInteger(n) ? `${n}.0` : String(n));
  const centre = ([x, , z]) => `vec2(${glslNumber(x)},${glslNumber(z)})`;
  assert.ok(text.includes(centre(stationAnchors.about)), 'bamboo clearing centre');
  assert.ok(text.includes(centre(stationAnchors.projects)), 'stone stack centre');
  assert.ok(text.includes('1.75'), 'ring radius');
  assert.ok(Math.abs(raked.RAKE_RING_WIDTH - 4 * raked.RAKE_PERIOD) < 1e-9, 'four rings');
  assert.equal(raked.RAKE_PERIOD, .34);
  assert.equal(raked.RAKE_DEPTH, .22);
  assert.match(text, /vRakePosition\.z/, 'straight lines follow world z');
  assert.match(text, /vRakeNormal/, 'top face only');
  assert.doesNotMatch(read('raked-sand.mjs'), /1\.15|3\.25|-\.34/, 'pond numbers come from connected-waterway.mjs');
});

test('applyRakedSand does nothing when GardenSand is missing', () => {
  needModule();
  const f = glbFixture();
  f.sand.removeFromParent();
  const hook = f.other.material.onBeforeCompile;
  assert.equal(raked.applyRakedSand(f.root), null);
  assert.equal(f.other.material.onBeforeCompile, hook);
  assert.equal(raked.applyRakedSand(null), null);
});

test('scene wires the rake changes in the planned order', () => {
  const scene = read('scene.js');
  const at = text => {const i = scene.indexOf(text); assert.ok(i >= 0, `${text} present`); return i;};
  const remove = at('removeGlbRakeLines(garden.scene)');
  const detail = at('detailGardenSurfaces(garden.scene)');
  const apply = at('applyRakedSand(garden.scene)');
  const traverse = at('garden.scene.traverse(object=>{');
  const add = at('scene.add(garden.scene)');
  const lighting = at('createGardenLighting(');
  assert.ok(remove < detail && remove < traverse, 'rake meshes are removed before they can be picked');
  assert.ok(detail < apply, 'the sand clone exists before the shader is attached');
  assert.ok(apply < add && apply < lighting);
  assert.match(scene, /raked-sand\.mjs\?v=3/);
  assert.match(scene, /replaceProjectStones\(garden\.scene\)/);
});

test('raked rings also circle the pond and the pavilion, and the open lines gently wave', () => {
  needModule();
  const f = glbFixture();
  raked.applyRakedSand(f.root);
  const shader = stubShader();
  f.sand.material.onBeforeCompile(shader, {});
  const text = shader.fragmentShader;
  const pond = waterway.gardenPondEllipse;
  for (const value of [pond.center.x, pond.center.z, pond.radiusX, pond.radiusZ]) assert.ok(text.includes(String(value)), `pond constant ${value}`);
  assert.ok(text.includes('vec2(-4.0,-2.0)'), 'pavilion centre');
  assert.ok(text.includes('vec2(2.1,1.6)'), 'pavilion platform half size');
  assert.match(text, /rakePavilionDistance\(p\)/);
  assert.match(text, /rakeEllipseDistance\(p,/);
  assert.ok(raked.RAKE_WAVE_AMPLITUDE > 0 && raked.RAKE_WAVE_AMPLITUDE <= .3, 'a gentle wave');
  assert.ok(raked.RAKE_WAVE_AMPLITUDE < raked.RAKE_PERIOD, 'waves never cross the next line');
  assert.match(text, /vRakePosition\.z\+RAKE_WAVE_AMPLITUDE\*sin\(vRakePosition\.x\*RAKE_WAVE_FREQUENCY\)/);
});
