import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {isInWaterway} from '../dist/connected-waterway.mjs';
import * as layout from '../dist/detail-layout.mjs';
import {stationAnchors} from '../dist/station-layout.mjs';

// A missing module must fail each test, not the whole file at load time.
const loaded = await import('../dist/journey-route.mjs').then(module => module, loadError => ({loadError}));
const route = () => {
  assert.ok(!loaded.loadError, `journey-route.mjs must exist: ${loaded.loadError?.message}`);
  return loaded;
};

const dist = new URL('../dist/', import.meta.url);
const source = name => readFileSync(new URL(name, dist), 'utf8');

const MAIN = [[-3.6, .55], [-2.75, .72], [-1.92, .98], [-1.17, 1.38], [-.62, 2.05], [-.38, 2.88], [-.42, 3.74]];
const BRANCH = [[-1.18, .56], [-.44, .14], [.3, -.28], [1.04, -.7], [1.78, -1.12]];
// The pavilion entry step, and the bridge, which now crosses the pond's right lobe away from the route.
const STEP = {minX: -4 - 2.15 / 2, maxX: -4 + 2.15 / 2, minZ: -.22 - .55 / 2, maxZ: -.22 + .55 / 2};
const BRIDGE_ENDS = [{x: 3.02, z: 3.03}, {x: 4.98, z: 3.03}].map(layout.placeBridgePoint);
const NOMINAL = [...MAIN, ...BRANCH].map(() => [.38, .30]);

const inside = (stone, x, z, margin = 0) => {
  const dx = x - stone.x, dz = z - stone.z;
  const u = dx * Math.cos(stone.heading) + dz * Math.sin(stone.heading);
  const v = -dx * Math.sin(stone.heading) + dz * Math.cos(stone.heading);
  return (u / (stone.along + margin)) ** 2 + (v / (stone.across + margin)) ** 2 < 1;
};
const rim = (stone, steps = 120) => Array.from({length: steps}, (_, i) => {
  const t = i / steps * Math.PI * 2;
  const u = stone.along * Math.cos(t), v = stone.across * Math.sin(t);
  return [stone.x + u * Math.cos(stone.heading) - v * Math.sin(stone.heading), stone.z + u * Math.sin(stone.heading) + v * Math.cos(stone.heading)];
});
const inRect = (rect, [x, z]) => x > rect.minX && x < rect.maxX && z > rect.minZ && z < rect.maxZ;
const rectGap = (rect, points) => Math.min(...points.map(([x, z]) => Math.hypot(Math.max(rect.minX - x, 0, x - rect.maxX), Math.max(rect.minZ - z, 0, z - rect.maxZ))));
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('one shared list holds exactly the 12 stones, in order, with the specified centres and shrink-only sizes', () => {
  const {journeyStones, journeyMainStones, journeyBranchStones, journeyEastStones} = route();
  assert.equal(journeyStones.length, 12);
  assert.deepEqual(journeyStones.map(s => [s.x, s.z]), [...MAIN, ...BRANCH]);
  journeyStones.forEach((stone, i) => {
    const [along, across] = NOMINAL[i];
    assert.ok(stone.along <= along && stone.along >= along * .9, `stone ${i} along ${stone.along}`);
    assert.ok(stone.across <= across && stone.across >= across * .9, `stone ${i} across ${stone.across}`);
    assert.ok(Number.isFinite(stone.heading));
  });
  assert.equal(journeyMainStones.length, 7);
  assert.equal(journeyBranchStones.length, 5);
  assert.equal(journeyEastStones.length, 0, 'no east leg: the route no longer crosses the pond');
});

test('no two stone footprints overlap', () => {
  const {journeyStones} = route();
  for (const [i, a] of journeyStones.entries()) {
    for (const [j, b] of journeyStones.entries()) {
      if (i >= j) continue;
      assert.ok(!inside(b, a.x, a.z) && !inside(a, b.x, b.z), `centres ${i}/${j}`);
      assert.ok(rim(a).every(([x, z]) => !inside(b, x, z)), `stone ${i} rim enters ${j}`);
      assert.ok(rim(b).every(([x, z]) => !inside(a, x, z)), `stone ${j} rim enters ${i}`);
    }
  }
});

test('every stone rim is on dry ground, clear of the bridge and the pavilion step', () => {
  const {journeyStones} = route();
  journeyStones.forEach((stone, i) => {
    for (const point of rim(stone)) {
      assert.equal(isInWaterway(...point), false, `stone ${i} rim ${point} is in the water`);
      for (const end of BRIDGE_ENDS) assert.ok(Math.hypot(point[0] - end.x, point[1] - end.z) > 1.5, `stone ${i} rim ${point} is near the bridge`);
      assert.ok(!inRect(STEP, point), `stone ${i} rim ${point} is on the pavilion step`);
    }
    assert.equal(isInWaterway(stone.x, stone.z), false);
  });
});

test('the route winds from the pavilion down the middle, with a branch up to the rock island', () => {
  const {journeyMainStones, journeyBranchStones, journeyStones} = route();
  for (let i = 1; i < journeyMainStones.length; i++) {
    assert.ok(gap(journeyMainStones[i - 1], journeyMainStones[i]) <= 1.0, `main step ${i}`);
    assert.ok(journeyMainStones[i].z > journeyMainStones[i - 1].z, `main step ${i} heads toward the front`);
  }
  assert.ok(rectGap(STEP, rim(journeyMainStones[0])) < .5, 'first stone sits beside the pavilion step');
  assert.ok(journeyMainStones.at(-1).z > 3.5, 'the route reaches the front of the garden');
  assert.ok(journeyMainStones.slice(3).every(s => Math.abs(s.x) < 1.3), 'its lower half runs down the middle');
  // The branch leaves the third main stone and its steps stay within a stride.
  const chain = [journeyMainStones[2], ...journeyBranchStones];
  for (let i = 1; i < chain.length; i++) assert.ok(gap(chain[i - 1], chain[i]) <= 1.0, `branch step ${i}`);
  assert.equal(journeyStones.indexOf(journeyBranchStones[0]), journeyMainStones.length);
});

test('the branch reaches the moss island of station 01', () => {
  const {journeyBranchStones} = route();
  const file = readFileSync(new URL('assets/garden.glb', dist));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const binary = file.subarray(28 + jsonLength);
  const node = gltf.nodes.find(candidate => candidate.name === 'Projects_Velvet_moss_01');
  const accessor = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
  const view = gltf.bufferViews[accessor.bufferView];
  const start = binary.byteOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const floats = new Float32Array(binary.buffer.slice(start, start + accessor.count * 12));
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...node.translation), new THREE.Quaternion(...node.rotation), new THREE.Vector3(1, 1, 1));
  const island = [];
  for (let i = 0; i < accessor.count; i++) {
    const p = new THREE.Vector3(floats[i * 3], floats[i * 3 + 1], floats[i * 3 + 2]).applyMatrix4(matrix);
    // Station 01 stays at its authored spot; only the ground-level moss counts.
    if (p.y < .2) island.push([p.x, p.z]);
  }
  assert.ok(island.length > 100);
  const last = journeyBranchStones.at(-1);
  const nearest = Math.min(...island.map(([x, z]) => Math.hypot(x - last.x, z - last.z)));
  assert.ok(nearest < .3, `last branch stone is ${nearest.toFixed(2)} from the island`);
});

test('station 02 anchor derives from the fifth main stone', () => {
  const {journeyMainStones} = route();
  assert.deepEqual([...stationAnchors.experience], [journeyMainStones[4].x, .25, journeyMainStones[4].z]);
  assert.match(source('station-layout.mjs'), /from '\.\/journey-route\.mjs\?v=2'/);
});

test('gravel derives from the route and keeps off the stones and the water', () => {
  const {journeyStones} = route();
  const gravel = layout.journeyGravelPlan();
  assert.ok(gravel.length > 60, `${gravel.length} gravel points`);
  for (const point of gravel) {
    assert.ok(journeyStones.some(s => ((point.x - s.x) / .73) ** 2 + ((point.z - s.z) / .52) ** 2 <= 1), 'near a route stone');
    assert.ok(journeyStones.every(s => !inside(s, point.x, point.z)), 'not under a stone');
    assert.equal(isInWaterway(point.x, point.z), false);
    assert.ok(Number.isFinite(point.variation));
  }
  assert.deepEqual(gravel, layout.journeyGravelPlan(), 'deterministic');
  assert.ok(journeyStones.every(s => gravel.some(p => Math.hypot(p.x - s.x, p.z - s.z) < .9)), 'every stone is edged');
});

test('station 02 tufts ring every route stone with the widened ring', () => {
  const {journeyStones} = route();
  const {experience} = layout.gardenGroundcoverPlan();
  assert.ok(experience.length >= 30);
  for (const p of experience) assert.ok(journeyStones.some(s => ((p.x - s.x) / .63) ** 2 + ((p.z - s.z) / .44) ** 2 <= 1.0001), 'inside a route stone ring');
  assert.ok(experience.some(p => journeyStones.every(s => ((p.x - s.x) / .63) ** 2 + ((p.z - s.z) / .3) ** 2 > 1)), 'ring is wider than the old .3');
});

test('no tuft in any landmark ring or meadow sits inside a stone footprint', () => {
  const {journeyStones} = route();
  const plan = layout.gardenGroundcoverPlan();
  for (const [station, points] of Object.entries(plan)) {
    assert.ok(points.length >= 30, `${station} keeps ${points.length} points`);
    for (const p of points) assert.ok(journeyStones.every(s => !inside(s, p.x, p.z, .05)), `${station} tuft ${p.x},${p.z} touches a stone`);
  }
  for (const p of layout.gardenMeadowTuftPlan()) {
    assert.ok(journeyStones.every(s => !inside(s, p.x, p.z, .05)), `meadow tuft ${p.x},${p.z} touches a stone`);
  }
});

test('journey plants sit beside the route, off the stones and out of the water', () => {
  const {journeyStones} = route();
  const plants = layout.journeyPlantPlan();
  assert.ok(plants.length >= 5 && plants.length <= 10, `${plants.length} plants`);
  for (const plant of plants) {
    const nearest = journeyStones.reduce((best, s) => gap(plant, s) < gap(plant, best) ? s : best);
    assert.ok(gap(plant, nearest) < 1.0, 'derived from a stone');
    assert.ok(journeyStones.every(s => !inside(s, plant.x, plant.z, .1)), `plant ${plant.x},${plant.z} touches a stone`);
    for (let k = 0; k < 8; k++) {
      const angle = k * Math.PI / 4;
      assert.equal(isInWaterway(plant.x + Math.cos(angle) * .2, plant.z + Math.sin(angle) * .2), false, `plant ${plant.x},${plant.z} leans over water`);
    }
    assert.equal(isInWaterway(plant.x, plant.z), false);
    assert.ok(Number.isInteger(plant.seed));
  }
  assert.ok(plants.some(p => p.z < .2), 'the branch to the rock island is planted');
  assert.deepEqual(plants, layout.journeyPlantPlan(), 'deterministic');
});

test('the old stepping-stone and plant coordinates are gone from every dist module', () => {
  const old = [
    [-2.30, -.12], [-1.48, .22], [-.68, .52], [.20, .72], [.95, 1.16], [1.35, 1.92], [1.20, 2.77], [.63, 3.53], [-.14, 4.03],
    [-2.35, -.65], [-1.66, -.32], [-1.15, .86], [-.43, -.04], [-.18, 1.15], [.48, .26], [1.58, .88], [.8, 1.95], [1.68, 2.45], [.72, 3.05], [-.46, 3.61],
  ];
  const forms = n => [...new Set([String(n), n.toFixed(2), String(n).replace('0.', '.'), n.toFixed(2).replace('0.', '.')])];
  const files = readdirSync(dist).filter(name => /\.(js|mjs)$/.test(name));
  assert.ok(files.includes('detail-layout.mjs') && files.includes('focus-details.js'));
  for (const name of files) {
    const text = readFileSync(new URL(name, dist), 'utf8').replace(/\s+/g, '');
    for (const [x, z] of old) {
      for (const a of forms(x)) for (const b of forms(z)) assert.ok(!text.includes(`${a},${b}`), `${name} still contains ${a},${b}`);
    }
  }
});

test('scene.js replaces the stones before the surfaces are detailed, and detailGardenSurfaces stays separate', () => {
  const scene = source('scene.js');
  const replace = scene.indexOf('replaceJourneyStones(garden.scene)');
  assert.ok(replace > 0, 'scene.js calls replaceJourneyStones');
  assert.ok(replace < scene.indexOf('detailGardenSurfaces(garden.scene)'));
  assert.match(scene, /import \{[^}]*replaceJourneyStones[^}]*\} from '\.\/scene-details\.js\?v=9'/);
  const body = source('scene-details.js').match(/export function detailGardenSurfaces[\s\S]*?\n}\n/);
  assert.ok(body, 'detailGardenSurfaces is still exported');
  assert.doesNotMatch(body[0], /replaceJourneyStones/);
});

test('cache-busting: no module loads under two URLs and the changed modules carry the new revisions', () => {
  const urls = new Map();
  const walk = directory => {
    for (const entry of readdirSync(directory, {withFileTypes: true})) {
      if (entry.isDirectory()) {
        if (!['vendor', 'assets', 'bamboo-3d'].includes(entry.name)) walk(new URL(`${entry.name}/`, directory));
      } else if (/\.(js|mjs)$/.test(entry.name)) {
        const file = new URL(entry.name, directory);
        for (const match of readFileSync(file, 'utf8').matchAll(/(?:from\s*|import\()\s*'(\.[^']+)'/g)) {
          const target = new URL(match[1], file);
          urls.set(target.pathname, new Set([...(urls.get(target.pathname) ?? []), target.search]));
        }
      }
    }
  };
  walk(dist);
  const doubled = [...urls].filter(([, versions]) => versions.size > 1).map(([path, versions]) => `${path}: ${[...versions]}`);
  assert.deepEqual(doubled, []);
  const versionOf = name => [...(([...urls].find(([path]) => path.endsWith(`/${name}`)) ?? [])[1] ?? [])];
  assert.deepEqual(versionOf('station-layout.mjs'), ['?v=4']);
  assert.deepEqual(versionOf('journey-route.mjs'), ['?v=2']);
  assert.deepEqual(versionOf('detail-layout.mjs'), ['?v=7']);
  assert.deepEqual(versionOf('detail-diorama.js'), ['?v=8']);
  assert.deepEqual(versionOf('focus-details.js'), ['?v=8']);
  assert.deepEqual(versionOf('scene-details.js'), ['?v=9']);
  assert.deepEqual(versionOf('scene.js'), ['?v=38']);
  assert.deepEqual(versionOf('raked-sand.mjs'), ['?v=3']);
  assert.deepEqual(versionOf('connected-waterway.mjs'), ['?v=9']);
  assert.deepEqual(versionOf('pond-response.mjs'), ['?v=6']);
  assert.deepEqual(versionOf('particle-water.mjs'), ['?v=9']);
  assert.deepEqual(versionOf('camera-pose.mjs'), ['?v=2']);
  assert.match(source('index.html'), /main\.js\?v=three-49/);
});

test('literal strings other tests and tooling search for are preserved', () => {
  assert.ok(source('scene.js').includes('const controls=new OrbitControls(camera,canvas);'));
  assert.ok(source('particle-water.mjs').includes('surface.update();current=frame;'));
  assert.ok(source('particle-water.mjs').includes('pool=createPondResponse({water:pondWater,center});'));
});
