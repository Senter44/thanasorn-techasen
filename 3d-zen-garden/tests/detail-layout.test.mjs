import test from 'node:test';
import assert from 'node:assert/strict';
import * as layout from '../dist/detail-layout.mjs';
import {roofSurfaceAt, roofTilePlan, scatterEllipse, gardenGroundcoverPlan, gardenMeadowPlan, bridgePlankPlan} from '../dist/detail-layout.mjs';

// A missing route module must fail the test that needs it, not this whole file.
const route = await import('../dist/journey-route.mjs').then(module => module, loadError => ({loadError}));

test('roof tiles follow the curved pavilion profile without exceeding its eaves', () => {
  const tiles = roofTilePlan();
  assert.equal(tiles.length, 360);
  assert.ok(tiles.every(tile => tile.x >= -6.46 && tile.x <= -1.52));
  assert.ok(tiles.every(tile => tile.z >= -4.08 && tile.z <= .08));
  assert.ok(tiles.every(tile => Math.abs(tile.y - roofSurfaceAt(tile.z) - .07) < .001));
  assert.ok(new Set(tiles.map(tile => Math.round(tile.y * 100))).size > 5);
});

test('scatter is deterministic, bounded, and handles an empty request', () => {
  const options = {seed: 41, count: 40, x: 3, z: -2, radiusX: 1.8, radiusZ: 1.2, inner: .65};
  const first = scatterEllipse(options);
  assert.deepEqual(first, scatterEllipse(options));
  assert.equal(first.length, 40);
  assert.deepEqual(scatterEllipse({...options, count: 0}), []);
  assert.ok(first.every(point => {
    const distance = ((point.x - 3) / 1.8) ** 2 + ((point.z + 2) / 1.2) ** 2;
    return distance >= .65 ** 2 && distance <= 1;
  }));
  assert.notDeepEqual(first, scatterEllipse({...options, seed: 42}));
});

test('invalid scatter dimensions are rejected before creating geometry', () => {
  assert.throws(() => scatterEllipse({seed: 1, count: -1, x: 0, z: 0, radiusX: 1, radiusZ: 1}), RangeError);
  assert.throws(() => scatterEllipse({seed: 1, count: 5, x: 0, z: 0, radiusX: 0, radiusZ: 1}), RangeError);
});

test('each portfolio landmark has ample bounded groundcover', () => {
  const plan = gardenGroundcoverPlan();
  assert.deepEqual(Object.keys(plan).sort(), ['about', 'contact', 'experience', 'projects', 'toolkit']);
  assert.ok(Object.values(plan).every(points => points.length >= 30));
  assert.ok(Object.values(plan).flat().every(point => Math.abs(point.x) < 7.3 && Math.abs(point.z) < 4.4));
  assert.ok(Object.values(plan).flat().length < 450);
});

test('pond bridge has a low, symmetric arch inside the water footprint', () => {
  const planks = bridgePlankPlan();
  assert.equal(planks.length, 11);
  assert.ok(planks.every(plank => plank.x > 2.8 && plank.x < 5.2 && plank.z === 3.03));
  assert.ok(planks.every(plank => plank.y >= .16 && plank.y < .5));
  assert.ok(Math.abs(planks[0].y - planks.at(-1).y) < 1e-10);
  assert.ok(planks[5].y > planks[0].y);
});

test('broad green spaces fill garden margins without swallowing the stone path', () => {
  const patches = gardenMeadowPlan();
  assert.ok(patches.length >= 6);
  // The patches in the middle of the sand were removed, so the total is lower than before.
  assert.ok(patches.reduce((area, patch) => area + Math.PI * patch.radiusX * patch.radiusZ, 0) > 13);
  assert.ok(patches.every(patch => patch.radiusX > .45 && patch.radiusZ > .35));
  assert.ok(patches.every(patch => Math.abs(patch.x) + patch.radiusX < 7.35 && Math.abs(patch.z) + patch.radiusZ < 4.4));
  assert.ok(!route.loadError, 'journey-route.mjs must exist');
  assert.ok(patches.every(patch => route.journeyStones.every(({x,z}) => ((x - patch.x) / (patch.radiusX + .23)) ** 2 + ((z - patch.z) / (patch.radiusZ + .23)) ** 2 > 1)));
  assert.ok(!patches.some(patch => patch.x === 4.15 && patch.z === -.05), 'the patch under the east stones is gone');
});

test('meadow patches leave the central sand open for the rake lines', () => {
  const patches = gardenMeadowPlan();
  assert.ok(patches.length >= 6);
  assert.equal(patches.length, 7);
  assert.deepEqual(patches.filter(({x, z}) => Math.abs(x) < 5 && Math.abs(z) < 2.8), []);
  for (const [x, z] of [[2.9, .08], [-.68, 2.76], [-.74, -1.45]]) {
    assert.ok(!patches.some(patch => patch.x === x && patch.z === z), `patch at ${x},${z} is removed`);
  }
});

test('groundcover uses the reduced tuft counts and still has 30 points per landmark', () => {
  const plan = gardenGroundcoverPlan();
  // Contact needs 34 raw tufts to keep 30 after the stone clearance filter.
  const caps = {projects: 36, about: 32, toolkit: 32, contact: 34, experience: 3 * route.journeyStones.length};
  for (const [station, cap] of Object.entries(caps)) {
    assert.ok(plan[station].length <= cap, `${station} has ${plan[station].length}, cap ${cap}`);
    assert.ok(plan[station].length >= 30, `${station} keeps 30 points, has ${plan[station].length}`);
  }
});

test('each meadow patch gets 20 tufts inside its own ellipse', () => {
  assert.equal(typeof layout.gardenMeadowTuftPlan, 'function', 'gardenMeadowTuftPlan must be exported');
  const tufts = layout.gardenMeadowTuftPlan();
  assert.equal(tufts.length, gardenMeadowPlan().length * 20);
});

test('route gravel is reduced to 8 per stone before filtering', () => {
  assert.ok(layout.journeyGravelPlan().length <= 8 * route.journeyStones.length);
  assert.ok(layout.journeyGravelPlan().length > 40);
});
