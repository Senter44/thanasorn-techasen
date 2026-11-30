import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {createParticleWater} from '../dist/particle-water.mjs';
import * as fluid from '../dist/fluid/solver.mjs';
import {BambooGeometry} from '../dist/fluid/geometry.mjs';

const source = path => readFileSync(new URL(`../dist/${path}`, import.meta.url), 'utf8');
const LIFT = 8; // The simulation's grid padding below the real bamboo.
// Namespace access keeps a missing export a per-test failure instead of a load error.
const draw = (point, angle) => fluid.fluidDrawPoint(point[0], point[1], point[2], angle);
const simPoint = (local, angle) => {
  const world = BambooGeometry.toWorld(local, angle);
  return [world[0], world[1] + LIFT, world[2]];
};
const localOf = (point, angle) => BambooGeometry.toLocal([point[0], point[1] - LIFT, point[2]], angle);
const fromTube = p => BambooGeometry.fromTube(p), toTube = p => BambooGeometry.toTube(p);
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-4, `${message}: ${a} vs ${b}`);

test('fluidDrawPoint pulls water near the scaled bore wall in to tube radius 2.7 along the same direction', () => {
  for (const angle of [-.3, .2, .78]) {
    for (const direction of [0, 1.1, 2.4, -2, Math.PI]) {
      // Arrange
      const local = fromTube([10, 3.85 * Math.cos(direction), 3.85 * Math.sin(direction)]);
      const point = simPoint(local, angle);
      // Act
      const drawn = toTube(localOf(draw(point, angle), angle));
      // Assert
      near(drawn[0], toTube(local)[0], 'same tube x');
      near(Math.hypot(drawn[1], drawn[2]), 2.7, 'drawn tube radius');
      near(drawn[1] / 2.7, Math.cos(direction), 'same direction (y)');
      near(drawn[2] / 2.7, Math.sin(direction), 'same direction (z)');
    }
  }
});

test('fluidDrawPoint leaves water already near the axis unchanged', () => {
  const point = simPoint(fromTube([10, 2, 0]), .2);
  assert.deepEqual(draw(point, .2), point);
});

test('fluidDrawPoint leaves water outside the bore unchanged', () => {
  const angle = .2;
  const cases = {
    'free air': simPoint(fromTube([10, 20, 3]), angle),
    'open mouth beyond the slanted cut': simPoint(fromTube([-2, 3.85, 0]), angle),
    'behind the node': simPoint(fromTube([20, 3.85, 0]), angle),
    'pond reservoir': [28.43, 5, 18],
  };
  for (const [name, point] of Object.entries(cases)) {
    assert.deepEqual(draw(point, angle), point, name);
  }
});

test('fluidDrawPoint returns the point unchanged for a NaN or undefined angle', () => {
  const point = simPoint(fromTube([10, 3.85, 0]), .2);
  for (const angle of [NaN, undefined]) {
    const drawn = draw(point, angle);
    assert.deepEqual(drawn, point);
    assert.ok(drawn.every(Number.isFinite));
  }
});

test('a drawn blob cannot show through the bamboo wall', () => {
  // Largest reach of a drawn blob: pulled-in radius (scaled to real units) plus the metaball radius in
  // world units. particle-water.mjs draws balls with strength .008 and
  // subtract 12 on a 56-unit mapping, so reach = 56*sqrt(.008/12).
  const reach = (BambooGeometry.outer - 1.5 / BambooGeometry.scale) * BambooGeometry.scale + 56 * Math.sqrt(.008 / 12);
  assert.ok(reach < BambooGeometry.outer * BambooGeometry.scale, `reach ${reach} must stay inside the scaled outer wall`);
  assert.match(source('particle-water.mjs'), /\.008,12/);
  assert.match(source('particle-water.mjs'), /\/56/);
});

test('fluidDrawPoint does not mutate anything and is repeatable', () => {
  const point = simPoint(fromTube([10, 3.85, 0]), .2), copy = [...point];
  const first = draw(point, .2), second = draw(point, .2);
  assert.deepEqual(first, second);
  assert.deepEqual(point, copy);
  assert.notStrictEqual(first, point);
});

test('the drawn ball uses the pulled-in position while onFrame and the particles keep true positions', async () => {
  // Arrange
  const scene = new THREE.Scene(), bambooRoot = new THREE.Group();
  bambooRoot.rotation.set(Math.PI / 2, 0, 0); bambooRoot.scale.setScalar(.07);
  bambooRoot.position.set(.06, .13, -3.26); scene.add(bambooRoot);
  const initial = fluid.createInitialParticles(), angle = .2;
  const particles = initial.slice();
  particles.set(simPoint(fromTube([10, 3.85, 0]), angle), 0);
  const truth = particles.slice(), frames = [];
  const solver = {initial, dispose() {}, advance: async () => ({particles, angle, phase: 'Tipping', cycles: 1, time: 1, ...fluid.inspectParticleLoad(particles, angle)})};
  const controller = await createParticleWater({scene, bambooRoot, waterHeight: .14, onFrame: frame => frames.push(frame), createSolver: async () => solver});
  const mesh = scene.getObjectByName('ShishiParticleWater'), balls = [], addBall = mesh.addBall.bind(mesh);
  mesh.addBall = (...args) => {balls.push(args); return addBall(...args);};
  // Act
  controller.step(.05); await new Promise(resolve => setImmediate(resolve)); controller.present(true);
  // Assert
  const [x, y, z] = truth, [dx, dy, dz] = fluid.fluidDrawPoint(x, y, z, angle);
  const pulled = balls.find(ball => Math.abs(ball[0] - (dx - 2) / 56) < 1e-9 && Math.abs(ball[1] - (dy - 3) / 56) < 1e-9 && Math.abs(ball[2] - (dz + 10) / 56) < 1e-9);
  assert.ok(pulled, 'a ball is drawn at the pulled-in position');
  assert.deepEqual(pulled.slice(3), [.008, 12]);
  assert.ok(!balls.some(ball => Math.abs(ball[0] - (x - 2) / 56) < 1e-9 && Math.abs(ball[1] - (y - 3) / 56) < 1e-9 && Math.abs(ball[2] - (z + 10) / 56) < 1e-9), 'the true position is not drawn');
  assert.deepEqual(particles, truth, 'frame particles are untouched');
  assert.equal(frames.at(-1).angle, angle);
  controller.dispose();
});

test('advance.wgsl applies air drag below 46 outside the bore before the position update', () => {
  const shader = source('fluid/advance.wgsl');
  const drag = shader.match(/if\(([^\n]*)\)\s*\{\s*p\.v\.x\*=([\d.]+);\s*p\.v\.z\*=([\d.]+);\s*\}/);
  assert.ok(drag, 'drag statement exists');
  assert.ok(Number(drag[2]) < 1 && Number(drag[3]) < 1, 'drag factors are below 1');
  assert.match(drag[1], /p\.position\.y<46\./);
  assert.match(drag[1], /length\(airLocal\.yz\)>4\.05\*tubeScale/);
  assert.match(drag[1], /airLocal\.x<17\.\*\(1\.-tubeScale\)\+\.85\*airLocal\.y/);
  assert.ok(shader.indexOf(drag[0]) < shader.indexOf('p.position+=p.v*b.rotation.w'), 'drag is applied before moving');
  const grid = source('fluid/grid.wgsl');
  const feeder = Number(grid.match(/p\.y>(\d+)\./)[1]);
  assert.equal(feeder, 48);
  assert.ok(46 < feeder, 'drag limit leaves the feeder inflow untouched');
});

test('shader and module URLs are versioned through the whole importer chain', () => {
  assert.match(source('fluid/solver.mjs'), /\$\{name\}\.wgsl\?v=3/);
  assert.match(source('particle-water.mjs'), /\.\/fluid\/solver\.mjs\?v=3/);
  assert.match(source('scene.js'), /\.\/particle-water\.mjs\?v=9/);
  assert.match(source('main.js'), /\.\/scene\.js\?v=37/);
  assert.match(source('index.html'), /\.\/main\.js\?v=three-48/);
});
