import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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

test('pond bridge plank plan has a low, symmetric arch', () => {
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
  const caps = {projects: 36, about: 44, toolkit: 32, contact: 34, experience: 4 * route.journeyStones.length};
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

test('a fuller bamboo grove stands behind and beside the shishi-odoshi, never in front of its pool', async () => {
  const {isInWaterway} = await import('../dist/connected-waterway.mjs');
  assert.equal(typeof layout.bambooGrovePlan, 'function', 'detail-layout exports bambooGrovePlan');
  const stalks = layout.bambooGrovePlan();
  assert.ok(stalks.length >= 12 && stalks.length <= 24, `${stalks.length} stalks`);
  for (const original of [[-3.07, 2.06], [-2.82, 2.72], [-5.35, 1.76]]) {
    assert.ok(stalks.some(s => s.x === original[0] && s.z === original[1]), `keeps the original stalk at ${original}`);
  }
  for (const {x, z, height, radius} of stalks) {
    assert.ok(x > -6.6 && x < -2.2 && z > 1, `stalk ${x},${z} stays around the bottom-left lawn`);
    assert.ok(z <= 3.3, `stalk ${x},${z} would stand in front of the pool and hide it`);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
      assert.equal(isInWaterway(x + Math.cos(a) * .2, z + Math.sin(a) * .2), false, `stalk ${x},${z} stands clear of the pool`);
    }
    assert.ok(!route.journeyStones.some(s => Math.hypot(s.x - x, s.z - z) < s.along + .25), `stalk ${x},${z} is off the stepping stones`);
    assert.ok(!(x > -4.7 && x < -3.2 && z > 1.3 && z < 2.75), `stalk ${x},${z} keeps clear of the shishi-odoshi rig`);
    assert.ok(height >= 1.8 && height <= 2.9, `height ${height}`);
    assert.ok(radius >= .028 && radius <= .05, `radius ${radius}`);
  }
  for (let i = 0; i < stalks.length; i++) {
    for (let j = i + 1; j < stalks.length; j++) {
      assert.ok(Math.hypot(stalks[i].x - stalks[j].x, stalks[i].z - stalks[j].z) > .12, `stalks ${i} and ${j} do not overlap`);
    }
  }
  assert.deepEqual(stalks, layout.bambooGrovePlan(), 'deterministic');
});

test('groundcover tufts never sit under the pool or pond water', async () => {
  const {isInWaterway} = await import('../dist/connected-waterway.mjs');
  for (const [station, points] of Object.entries(gardenGroundcoverPlan())) {
    for (const {x, z} of points) assert.equal(isInWaterway(x, z), false, `${station} tuft at ${x.toFixed(2)},${z.toFixed(2)} is under water`);
  }
});

test('the placed bridge spans the pond with both ends on its banks', async () => {
  const {isInGardenPond} = await import('../dist/connected-waterway.mjs');
  const planks = bridgePlankPlan().map(layout.placeBridgePoint);
  const middle = planks[Math.floor(planks.length / 2)];
  assert.ok(isInGardenPond(middle.x, middle.z), `bridge middle at ${middle.x.toFixed(2)},${middle.z.toFixed(2)} is over the water`);
  for (const end of [planks[0], planks.at(-1)]) {
    const nearShore = [-.35, 0, .35].some(d => !isInGardenPond(end.x + d, end.z + d));
    assert.ok(nearShore, `bridge end at ${end.x.toFixed(2)},${end.z.toFixed(2)} reaches the bank`);
  }
});

test('edge trees frame both sides of the garden without blocking stations, water or lanterns', async () => {
  const {isInWaterway} = await import('../dist/connected-waterway.mjs');
  const {stationAnchors} = await import('../dist/station-layout.mjs');
  assert.equal(typeof layout.edgeTreePlan, 'function', 'detail-layout exports edgeTreePlan');
  const trees = layout.edgeTreePlan();
  const kinds = kind => trees.filter(tree => tree.kind === kind);
  assert.equal(kinds('maple').length, 4, 'four red maples');
  assert.equal(kinds('green').length, 3);
  assert.equal(kinds('pine').length, 1);
  assert.equal(kinds('shrub').length, 2);
  assert.equal(trees.length, 10);
  const lanterns = [[-7.1, -4.15], [6.95, -3.9], [-6.95, 3.9], [6.95, 3.9]];
  for (const tree of trees) {
    const where = `${tree.kind} at ${tree.x},${tree.z}`;
    if (tree.kind === 'shrub') assert.ok(tree.z >= 4.2 && tree.height <= .6, `${where}: low, along the front edge`);
    else assert.ok(Math.abs(tree.x) >= 5.9 && tree.height <= 2.5, `${where}: along a side edge, below the pavilion`);
    assert.ok(Math.abs(tree.x) <= 7.4 && Math.abs(tree.z) <= 4.45, `${where}: on the platform`);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
      assert.equal(isInWaterway(tree.x + Math.cos(a) * .3, tree.z + Math.sin(a) * .3), false, `${where}: trunk stays dry`);
    }
    for (const [lx, lz] of lanterns) assert.ok(Math.hypot(tree.x - lx, tree.z - lz) >= .8, `${where}: clear of the lantern at ${lx},${lz}`);
    for (const [place, [ax, , az]] of Object.entries(stationAnchors)) {
      assert.ok(Math.hypot(tree.x - ax, tree.z - az) >= 2.4, `${where}: clear of station ${place}`);
    }
    assert.ok(!route.journeyStones.some(s => Math.hypot(s.x - tree.x, s.z - tree.z) < 1), `${where}: off the path`);
  }
  assert.ok(kinds('maple').some(t => t.x < 0) && kinds('maple').some(t => t.x > 0 && t.z < -3), 'maples down the left and in the top-right corner, like the picture');
  assert.ok(trees.some(t => t.x < -5.9 && t.z > 2.5) && trees.some(t => t.x > 5.9 && t.z > 2), 'both front-side strips are covered');
  assert.deepEqual(trees, layout.edgeTreePlan(), 'deterministic');
});

test('the diorama builds leafy edge-tree crowns from a few shared instanced shapes', () => {
  const diorama = readFileSync(new URL('../dist/detail-diorama.js', import.meta.url), 'utf8');
  assert.match(diorama, /edgeTreePlan/);
  assert.match(diorama, /function addEdgeTrees\(scene\)/);
  assert.match(diorama, /addEdgeTrees\(scene\);/);
  const body = diorama.slice(diorama.indexOf('function addEdgeTrees(scene)'));
  const builder = body.slice(0, body.indexOf('\n}\n'));
  assert.equal((builder.match(/new THREE\.InstancedMesh\(/g) ?? []).length, 2, 'trunks and leaves: two draw calls');
  assert.doesNotMatch(builder, /new THREE\.Mesh\(/, 'no per-tree meshes');
  assert.match(builder, /EdgeTreeLeaves/);
  assert.doesNotMatch(builder, /IcosahedronGeometry|ConeGeometry/, 'crowns are many small leaves, not solid blobs');
});
