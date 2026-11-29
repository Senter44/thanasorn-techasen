import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as orientation from '../dist/bamboo-orientation.mjs';
import * as fluid from '../dist/fluid/solver.mjs';
import {BambooGeometry} from '../dist/fluid/geometry.mjs';
import {ShishiMechanism} from '../dist/fluid/mechanism.mjs';

// Namespace access keeps a missing export a per-test failure instead of a load error.
const source = path => readFileSync(new URL(`../dist/${path}`, import.meta.url), 'utf8');
const LIFT = 8; // The simulation's grid padding below the real bamboo.
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message}: ${a} vs ${b}`);
const simPoint = (local, angle) => {
  const world = BambooGeometry.toWorld(local, angle);
  return [world[0], world[1] + LIFT, world[2]];
};

test('the receiving tube is 75% size and tube conversions keep the axle fixed', () => {
  // Arrange
  const axle = [17, 0, 0], q = [3, -2, 1.5];
  // Act
  const fixed = BambooGeometry.toTube(axle), back = BambooGeometry.fromTube(BambooGeometry.toTube(q));
  const tube = BambooGeometry.toTube(q), real = BambooGeometry.fromTube(tube);
  // Assert
  assert.equal(BambooGeometry.scale, .75);
  assert.deepEqual(fixed, axle);
  assert.deepEqual(BambooGeometry.fromTube(axle), axle);
  q.forEach((value, i) => { near(back[i], value, 'round trip'); near(real[i], value, 'inverse'); });
  near(tube[0], (3 - 17) / .75 + 17, 'tube x');
  near(tube[1], -2 / .75, 'tube y');
});

test('load measurement follows the smaller bore', () => {
  // Arrange
  const angle = -.3, data = new Float32Array(40);
  data.set(simPoint([10, -2.5, 0], angle), 0);
  data.set(simPoint([10, -3.5, 0], angle), 20);
  // Act
  const first = fluid.inspectParticleLoad(data.slice(0, 20), angle), second = fluid.inspectParticleLoad(data.slice(20), angle);
  // Assert
  assert.equal(first.inside, 1, 'inside the new bore');
  assert.equal(second.inside, 0, 'beyond the new 3.04 inner radius');
  assert.ok(Math.hypot(-3.5, 0) < BambooGeometry.inner, 'it would be inside the old full-size bore');
});

test('starting water sits inside the smaller bore', () => {
  // Arrange
  const data = fluid.createInitialParticles(), angle = -.3;
  // Act
  const load = fluid.inspectParticleLoad(data, angle);
  const radii = [];
  for (let i = 0; i < data.length; i += 20) {
    const one = data.slice(i, i + 20);
    if (fluid.inspectParticleLoad(one, angle).inside !== 1) continue;
    const q = BambooGeometry.toTube(BambooGeometry.toLocal([one[0], one[1] - LIFT, one[2]], angle));
    radii.push(Math.hypot(q[1], q[2]));
  }
  // Assert
  assert.ok(load.inside >= 1 && load.inside <= 100, `inside ${load.inside}`);
  assert.equal(radii.length, load.inside);
  assert.ok(radii.every(r => r < 3.7), `max tube radius ${Math.max(...radii)}`);
});

test('the scaled mechanism tips at the scaled load, and the full-size one does not', () => {
  // Arrange
  const weight = BambooGeometry.scale ** 4, small = new ShishiMechanism(weight), full = new ShishiMechanism();
  const tooLight = new ShishiMechanism(weight);
  // Act and Assert
  assert.equal(full.loadScale, 1);
  for (let i = 0; i < 600; i++) small.step(1 / 60, 0, 0);
  assert.equal(small.angle, small.rest, 'dry tube stays at rest');
  for (let i = 0; i < 600; i++) tooLight.step(1 / 60, 20, 250);
  assert.equal(tooLight.angle, tooLight.rest, 'moment below the threshold stays at rest');
  for (let i = 0; i < 180; i++) small.step(1 / 60, 300 * weight, 4000 * weight);
  assert.ok(small.angle > .5, 'scaled moment tips');
  for (let i = 0; i < 600; i++) small.step(1 / 60, 0, 0);
  assert.equal(small.angle, small.rest);
  assert.equal(small.cycles, 1);
  const light = new ShishiMechanism(weight), heavy = new ShishiMechanism();
  for (let i = 0; i < 180; i++) { light.step(1 / 60, 40, 450); heavy.step(1 / 60, 40, 450); }
  assert.ok(light.angle > .5, 'the smaller tube tips with this amount');
  assert.equal(heavy.angle, heavy.rest, 'the full-size tube does not');
});

test('the rendered model and the water physics agree on where the tube is', () => {
  // Arrange
  const pivot = new THREE.Object3D(), bamboo = new THREE.Object3D();
  pivot.add(bamboo);
  // Act
  orientation.scaleBambooAboutAxle(bamboo);
  pivot.updateMatrixWorld(true);
  // Assert
  for (const p of [[-3.44, -4.05, 0], [10, 4.7, 0], [18, 0, 4.7], [26, 0, 0], [17, 0, 0]]) {
    const expected = BambooGeometry.fromTube(p), world = bamboo.localToWorld(new THREE.Vector3(...p));
    near(world.x, expected[0] - BambooGeometry.axle, `x of ${p}`);
    near(world.y, expected[1], `y of ${p}`);
    near(world.z, expected[2], `z of ${p}`);
  }
});

test('shaders and solver share one injected tube scale', () => {
  const boundary = source('fluid/boundary.wgsl'), advance = source('fluid/advance.wgsl'), solver = source('fluid/solver.mjs');
  const body = boundary.slice(boundary.indexOf('fn bambooDistance'), boundary.indexOf('fn bambooNormal'));
  assert.match(body, /\/tubeScale\+vec3f\(17,0,0\)/);
  assert.match(body, /return tubeScale\*min\(min\(shell,cap\),node\)/);
  assert.match(advance, /4\.05\*tubeScale/);
  assert.match(advance, /17\.\*\(1\.-tubeScale\)/);
  assert.match(solver, /const tubeScale=\$\{geometry\.scale\.toFixed\(4\)\}/);
  assert.equal((solver.match(/boundary\+shaders\./g) || []).length, 3);
  assert.doesNotMatch(solver, /shaders\.boundary\+/);
});

test('feeder flow is reduced with the tube and no longer hard-coded', () => {
  assert.ok(fluid.feederFlow < .104);
  assert.ok(Math.abs(fluid.feederFlow - .0715) < .001, `feederFlow ${fluid.feederFlow}`);
  const solver = source('fluid/solver.mjs');
  assert.doesNotMatch(solver, /take\(\.104|,\.104,/);
  assert.match(solver, /take\(feederFlow,steps\)/);
  assert.match(solver, /feederFlow,0,Math\.cos\(lastAngle\)/);
});

test('the scene scales the tube about its axle through the shared helper', () => {
  const scene = source('scene.js');
  assert.match(scene, /scaleBambooAboutAxle\(bamboo\)/);
  assert.doesNotMatch(scene, /bamboo\.position\.set\(-17,0,0\)/);
});
