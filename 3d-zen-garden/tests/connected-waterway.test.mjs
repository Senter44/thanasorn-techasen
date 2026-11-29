import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {addConnectedWaterway, isInWaterway, waterwayOutline, waterwayHeight} from '../dist/connected-waterway.mjs';

// A missing route module must fail the test that needs it, not this whole file.
const route = await import('../dist/journey-route.mjs').then(module => module, loadError => ({loadError}));

function fixture() {
  const scene = new THREE.Scene();
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), new THREE.MeshPhysicalMaterial({color: 0x649783}));
  pond.name = 'PondWater'; pond.userData.destination = 'contact'; scene.add(pond);
  const bank = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial({color: 0x778877}));
  bank.name = 'Pond_Weathered_basalt_00'; bank.userData.destination = 'contact'; scene.add(bank);
  const basin = new THREE.Mesh(new THREE.TorusGeometry(.92, .18, 12, 48), new THREE.MeshStandardMaterial());
  basin.rotation.x = Math.PI / 2; basin.position.set(2.05, .23, -2); basin.userData.destination = 'about'; scene.add(basin);
  const basinWater = new THREE.Mesh(new THREE.CircleGeometry(.89, 40), new THREE.MeshPhysicalMaterial());
  basinWater.rotation.x = -Math.PI / 2; basinWater.position.set(2.05, .2, -2); scene.add(basinWater);
  const bamboo = new THREE.Mesh(new THREE.BoxGeometry(.2, 1, .2), new THREE.MeshStandardMaterial());
  bamboo.position.set(3.2, 1, -2); bamboo.userData.destination = 'about'; scene.add(bamboo);
  const bridge = new THREE.Group(); bridge.name = 'DetailedPondBridge'; scene.add(bridge);
  const details = new THREE.Group(); details.name = 'Focus05_Pond'; scene.add(details);
  const path = new THREE.Group(); path.name = 'DetailedJourneyPath'; scene.add(path);
  const lanterns = new THREE.Group(); lanterns.name = 'CornerStoneLanterns'; scene.add(lanterns);
  const selectable = [pond, bank, basin, bamboo];
  return {scene, pond, bank, basin, basinWater, bamboo, bridge, details, path, lanterns, selectable};
}

test('the long oval connects the basin and bridge while every route stone rim stays dry', () => {
  const outline = waterwayOutline();
  assert.ok(outline.length >= 100);
  assert.ok(Math.abs(THREE.ShapeUtils.area(outline)) > 8, 'larger than the original small pond');
  assert.ok(Math.abs(THREE.ShapeUtils.area(outline)) < 15, 'retain garden green space');
  assert.ok(outline.every(p => p.x > 1.45 && p.x < 6.3 && p.y > -3 && p.y < 4));
  for (const [x, z] of [[2.05,-2.5],[2.05,-2],[2.05,-1.2],[2.35,-.55],[2.85,0],[3.3,.65],[4,1.4],[4,2.5],[4,3.3]]) {
    assert.equal(isInWaterway(x, z), true, `continuous water at ${x},${z}`);
  }
  // The route's west landing stone sits at the pond edge, so a fixed margin cannot hold; test each real rim.
  assert.ok(!route.loadError, 'journey-route.mjs must exist');
  for (const [index, stone] of route.journeyStones.entries()) {
    for (let step = 0; step < 90; step++) {
      const angle = step / 90 * Math.PI * 2;
      const u = stone.along * Math.cos(angle), v = stone.across * Math.sin(angle);
      const x = stone.x + u * Math.cos(stone.heading) - v * Math.sin(stone.heading);
      const z = stone.z + u * Math.sin(stone.heading) + v * Math.cos(stone.heading);
      assert.equal(isInWaterway(x, z), false, `stone ${index} rim at ${x.toFixed(2)},${z.toFixed(2)} stays on dry ground`);
    }
  }
  assert.equal(isInWaterway(6.5, .5), false, 'right tree bank stays green');
  assert.equal(isInWaterway(-4, 2.7), false, 'station 01 stays unchanged');
});

test('one level water surface replaces the raised basin and sloping connector', () => {
  for (let z = -3; z < 4; z += .05) assert.equal(waterwayHeight(z), .14);
});

test('the whole water body is one lengthwise ellipse, without a narrow neck or wide lower bulb', () => {
  const c = Math.cos(-.34), s = Math.sin(-.34);
  for (const point of waterwayOutline()) {
    const dx = point.x - 3.03, dz = point.y - .35;
    const radius = ((c * dx + s * dz) / 1.15) ** 2 + ((-s * dx + c * dz) / 3.25) ** 2;
    assert.ok(Math.abs(radius - 1) < .002, `oval shoreline at ${point.x},${point.y}`);
  }
  for (const x of [2, 2.5, 3, 3.5]) assert.equal(isInWaterway(x, 0), true, 'open oval water replaces the skinny stream');
  assert.equal(isInWaterway(5.5, 2.45), false, 'remove the old wide lower lobe');
  assert.equal(isInWaterway(4, 3.8), false);
});

test('old closed pond edges are hidden and replaced by a connected, selectable water surface', () => {
  const f = fixture();
  const result = addConnectedWaterway(f);
  assert.equal(f.pond.visible, false);
  assert.equal(f.bank.visible, false);
  assert.ok(!f.selectable.includes(f.pond) && !f.selectable.includes(f.bank), 'hidden banks must not intercept clicks');
  assert.ok(f.selectable.includes(result.water));
  assert.equal(result.water.userData.destination, 'contact');
  assert.equal(f.basin.visible, false, 'remove the separate circular rim entirely');
  assert.equal(f.basinWater.visible, false, 'remove the circular water disk');
  assert.ok(!f.selectable.includes(f.basin), 'the invisible rim must not intercept clicks');
  assert.equal(f.bamboo.visible, true);
  assert.ok(f.selectable.includes(f.bamboo), 'keep the bamboo station interactive');
  const positions = result.water.geometry.attributes.position;
  assert.ok([...positions.array].every(Number.isFinite));
  for (let i = 0; i < positions.count; i++) assert.ok(Math.abs(positions.getY(i) - waterwayHeight(positions.getZ(i))) < 1e-5);
  assert.equal(result.water.castShadow, false);
  const bank = result.group.getObjectByName('PondConnectedBank');
  assert.ok(bank?.isInstancedMesh && bank.count > 30 && bank.count < 110);
  assert.equal(bank.castShadow, true);
  const bankPosition = new THREE.Vector3(), matrix = new THREE.Matrix4();
  const bankPoints = Array.from({length: bank.count}, (_, i) => {bank.getMatrixAt(i, matrix); return bankPosition.setFromMatrixPosition(matrix).clone();});
  assert.ok(bankPoints.some(p => p.z < -2.6), 'the stone border continues around the former basin');
  bankPoints.forEach((p, i) => assert.ok(p.distanceTo(bankPoints[(i + 1) % bankPoints.length]) < .4, 'no opening left for a separate basin'));
  assert.equal(result.group.getObjectByName('WaterwayBed').castShadow, false);
  assert.equal(f.path.visible, true);
  assert.deepEqual(f.path.position.toArray(), [0, 0, 0]);
  assert.equal(f.lanterns.visible, true);
  f.scene.updateMatrixWorld(true);
  const bridgeEnds = [3.02, 4.98].map(x => f.bridge.localToWorld(new THREE.Vector3(x, 0, 3.03)));
  assert.ok(bridgeEnds.every(p => !isInWaterway(p.x, p.z)), 'both bridge ends rest on the banks');
  assert.ok(bridgeEnds[0].distanceTo(bridgeEnds[1]) < 2, 'the bridge fits the narrower pond');
  const bridgeCenter = f.bridge.localToWorld(new THREE.Vector3(4, 0, 3.03));
  assert.ok(isInWaterway(bridgeCenter.x, bridgeCenter.z));
  const count = f.scene.children.length;
  assert.equal(addConnectedWaterway(f), result);
  assert.equal(f.scene.children.length, count);
});

test('water plants and all animated flow stay inside the new oval', () => {
  const f = fixture();
  const result = addConnectedWaterway(f);
  f.scene.updateMatrixWorld(true);
  for (const [x,z,r] of [[4.48,2.15,.18],[4.83,2.02,.145],[5.01,2.37,.16],[4.3,2.83,.12],[3.45,2.32,.22]]) {
    for (let a = 0; a < Math.PI * 2; a += .3) {
      const p = f.details.localToWorld(new THREE.Vector3(x + Math.cos(a) * r, .1, z + Math.sin(a) * r));
      assert.equal(isInWaterway(p.x, p.z), true, 'lilies and flower must float on water, not sand');
      assert.ok(p.y > waterwayHeight(p.z), 'lift water details above the shared water level');
    }
  }
  for (let time = 0; time < 10; time += .5) {
    result.setTime(time);
    result.group.children.filter(o => o.isLine).forEach(line => {
      const p = line.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) assert.equal(isInWaterway(p.getX(i), p.getZ(i)), true);
    });
  }
});

test('the unified surface has finite upward-facing triangles across its full extent', () => {
  const {water} = addConnectedWaterway(fixture());
  const p = water.geometry.attributes.position, indices = water.geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const z = [...indices.slice(i, i + 3)].map(index => p.getZ(index));
    assert.ok(Math.max(...z) - Math.min(...z) < .5);
  }
  assert.ok([...water.geometry.attributes.normal.array].every(Number.isFinite));
  for (let i = 0; i < p.count; i++) assert.ok(water.geometry.attributes.normal.getY(i) > .999);
});

test('grass is cleared only from the water footprint, with other instances and colors preserved', () => {
  const f = fixture();
  const grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(.1, .3), new THREE.MeshStandardMaterial(), 3);
  grass.name = 'IndividualGrassAndFernTufts';
  const matrix = new THREE.Matrix4();
  [[4,2.5],[2.85,0],[6.5,.5]].forEach(([x,z], i) => {grass.setMatrixAt(i, matrix.makeTranslation(x, .02, z)); grass.setColorAt(i, new THREE.Color(i === 2 ? 0x558833 : 0x334422));});
  f.scene.add(grass);
  addConnectedWaterway(f);
  assert.equal(grass.count, 1);
  grass.getMatrixAt(0, matrix);
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(matrix).toArray(), [6.5, .019999999552965164, .5]);
  const color = new THREE.Color(); grass.getColorAt(0, color);
  assert.equal(color.getHex(), 0x558833);
});

test('gentle flow follows the existing animation clock and adds no lights or render loop', () => {
  const f = fixture();
  const result = addConnectedWaterway(f);
  const flow = result.group.getObjectByName('StreamFlow_0');
  result.setTime(1);
  const first = [...flow.geometry.attributes.position.array];
  result.setTime(3);
  assert.notDeepEqual([...flow.geometry.attributes.position.array], first);
  const paused = [...flow.geometry.attributes.position.array];
  result.setTime(3);
  assert.deepEqual([...flow.geometry.attributes.position.array], paused);
  assert.ok(paused.every(Number.isFinite));
  assert.equal(f.scene.children.filter(o => o.isLight).length, 0);
});

test('shimmer animates the visible ellipse without changing hidden or shared water materials', () => {
  const f = fixture();
  f.pond.material.map = new THREE.Texture();
  f.pond.material.bumpMap = new THREE.Texture();
  f.pond.material.map.offset.set(.2, .3);
  f.pond.material.bumpMap.offset.set(.4, .5);
  const originalRoughness = f.pond.material.roughness;
  const {water, setTime} = addConnectedWaterway(f);
  assert.ok(water.material.map !== f.pond.material.map, 'moving texture offsets must not affect the old surface');
  assert.ok(water.material.bumpMap !== f.pond.material.bumpMap);
  const map = water.material.map, bump = water.material.bumpMap;
  const snapshot = () => [water.material.roughness, water.material.bumpScale, ...map.offset.toArray(), ...bump.offset.toArray()];
  setTime(1);
  const first = snapshot();
  setTime(3);
  assert.notEqual(water.material.roughness, first[0]);
  assert.notDeepEqual(map.offset.toArray(), first.slice(2, 4));
  assert.notDeepEqual(bump.offset.toArray(), first.slice(4, 6));
  const paused = snapshot();
  setTime(3);
  assert.deepEqual(snapshot(), paused, 'camera and day/night redraws must not advance paused water');
  setTime(1);
  assert.deepEqual(snapshot(), first, 'animation is based on elapsed time, not accumulated deltas');
  assert.ok(water.material.map === map && water.material.bumpMap === bump, 'reuse textures per frame');
  assert.equal(f.pond.material.roughness, originalRoughness);
  assert.deepEqual(f.pond.material.map.offset.toArray(), [.2, .3]);
  assert.deepEqual(f.pond.material.bumpMap.offset.toArray(), [.4, .5]);
  assert.equal(map.wrapS, THREE.RepeatWrapping);
  assert.equal(bump.wrapT, THREE.RepeatWrapping);
});

test('bamboo ripples expand above the visible pond, remain in the water and freeze with its clock', () => {
  const f = fixture();
  const ripples = Array.from({length: 3}, () => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.14, .158, 48), new THREE.MeshBasicMaterial({transparent: true, depthWrite: false}));
    ring.rotation.x = -Math.PI / 2; ring.position.set(2.05, .152, -2); f.scene.add(ring);
    return ring;
  });
  const {water, group, setTime} = addConnectedWaterway({...f, ripples});
  const ring = ripples[0];
  setTime(11);
  const firstScale = ring.scale.x;
  setTime(11.5);
  assert.notEqual(ring.scale.x, firstScale);
  const paused = [ring.scale.x, ring.material.opacity];
  setTime(11.5);
  assert.deepEqual([ring.scale.x, ring.material.opacity], paused);
  for (const overlay of [...ripples, ...group.children.filter(o => o.isLine)]) {
    assert.ok(overlay.renderOrder > water.renderOrder, 'transparent water must not paint over its ripples');
    assert.equal(overlay.material.depthTest, true, 'bridge and bamboo still occlude the water effects');
  }
  for (let time = 0; time < 28; time += .2) {
    setTime(time); f.scene.updateMatrixWorld(true);
    for (const ripple of ripples) {
      assert.ok(ripple.material.opacity >= 0 && ripple.material.opacity <= .6);
      const vertices = ripple.geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(ripple.matrixWorld);
        assert.ok(point.y > waterwayHeight());
        assert.ok(isInWaterway(point.x, point.z), 'ripple does not spread onto sand');
      }
    }
  }
});

test('ripples only follow a bamboo pour, fade fully, and do not loop during filling', () => {
  const f = fixture();
  const ripples = Array.from({length: 3}, () => new THREE.Mesh(
    new THREE.RingGeometry(.14, .158, 48),
    new THREE.MeshBasicMaterial({transparent: true, depthWrite: false}),
  ));
  const {setTime} = addConnectedWaterway({...f, ripples});
  const quiet = () => ripples.forEach(ripple => {
    assert.equal(ripple.visible, false, 'no permanent rings while the bamboo fills');
    assert.equal(ripple.material.opacity, 0);
  });
  quiet();
  for (const time of [1, 5, 9, 10.53, 14, 18, 24.53]) {setTime(time); quiet();}
  setTime(11);
  assert.ok(ripples[0].visible && ripples[0].material.opacity > 0);
  assert.equal(ripples[2].visible, false, 'waves start in a short staggered burst, not all at once');
  const firstRadius = ripples[0].scale.x;
  setTime(11.7);
  assert.ok(ripples[0].scale.x > firstRadius);
  assert.ok(ripples.every(ripple => ripple.visible));
  const snapshot = () => ripples.map(ripple => [ripple.visible, ripple.scale.x, ripple.material.opacity]);
  const paused = snapshot();
  setTime(11.7);
  assert.deepEqual(snapshot(), paused, 'pause freezes a splash instead of retriggering it');
  setTime(12.8);
  assert.ok(ripples.some(ripple => ripple.visible), 'let the last wave finish after pouring');
  for (const time of [13.2, 13.99, 14, 24.53]) {setTime(time); quiet();}
  setTime(25.7);
  assert.ok(ripples.every(ripple => ripple.visible), 'the next pour creates another burst');
  setTime(0); quiet();
});

test('real raycasts still distinguish station 03 from the expanded station 05 water', () => {
  const f = fixture();
  addConnectedWaterway(f);
  f.scene.updateMatrixWorld(true);
  const down = new THREE.Vector3(0, -1, 0);
  const pondHit = new THREE.Raycaster(new THREE.Vector3(4, 10, 2.5), down).intersectObjects(f.selectable, false)[0];
  const basinHit = new THREE.Raycaster(new THREE.Vector3(2.05, 10, -2), down).intersectObjects(f.selectable, false)[0];
  const bambooHit = new THREE.Raycaster(new THREE.Vector3(3.2, 10, -2), down).intersectObjects(f.selectable, false)[0];
  assert.equal(pondHit?.object.userData.destination, 'contact');
  assert.ok(basinHit?.object === f.scene.getObjectByName('PondConnectedWater'), 'the former basin is part of the same pond');
  assert.equal(bambooHit?.object.userData.destination, 'about');
  assert.equal(new THREE.Raycaster(new THREE.Vector3(1.35, 10, 1.92), down).intersectObjects(f.selectable, false).length, 0);
});

test('only channel ferns are hidden and missing decorative bridge/material assets are optional', () => {
  const f = fixture();
  f.bridge.removeFromParent();
  f.details.removeFromParent();
  f.basinWater = undefined;
  f.bank.material = new THREE.MeshBasicMaterial();
  const planting = new THREE.Group(); planting.name = 'Focus03_BambooBasin'; f.scene.add(planting);
  const fern = new THREE.Mesh(new THREE.BoxGeometry(.1, .2, .1)); fern.position.set(2.85, .1, 0);
  const bankFern = fern.clone(); bankFern.position.set(5, .1, -.5); planting.add(fern, bankFern);
  const gravel = new THREE.InstancedMesh(new THREE.BoxGeometry(.05, .05, .05), new THREE.MeshStandardMaterial(), 1);
  gravel.setMatrixAt(0, new THREE.Matrix4().makeTranslation(6, .02, 0)); f.scene.add(gravel);
  const result = addConnectedWaterway(f);
  assert.equal(fern.visible, false);
  assert.equal(bankFern.visible, true);
  assert.equal(gravel.count, 1);
  assert.ok(result.group.getObjectByName('PondConnectedBank').material.isMeshStandardMaterial);
});

test('missing fountain assets leave the garden untouched', () => {
  const f = fixture();
  assert.equal(addConnectedWaterway({...f, basin: null}), null);
  assert.equal(addConnectedWaterway({...f, pond: null}), null);
  assert.equal(f.pond.visible, true);
  assert.equal(f.bank.visible, true);
  assert.equal(f.selectable.length, 4);
});

test('the waterway is built after the station swap and updated only with scene motion', () => {
  const source = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(source, /connected-waterway\.mjs\?v=8/);
  assert.match(source, /pourStream\.visible=cycle\.pouring/, 'stream uses the same pour timing as the ripple burst');
  assert.ok(source.indexOf('addConnectedWaterway({scene,pond,basin,basinWater,selectable,ripples:rings})') > source.indexOf('swapGardenStations(scene)'));
  assert.match(source, /waterway\?\.setTime\(elapsed\)/);
  assert.doesNotMatch(source, /pond\.material\.roughness\s*=/, 'do not animate the hidden old pond');
  assert.doesNotMatch(source, /rings\.forEach/, 'the shared pond clock owns ripple animation');
  assert.match(source, /RingGeometry\(\.14,\.158,48\)/, 'ripple strokes are visible at the default camera distance');
  assert.match(source, /waterwayHeight\(mouth\.z\+pourOffset\.z\)/, 'pour ends at the pond surface');
  assert.match(source, /waterwayHeight\(2\.7\)\+\.012/, 'splash rings sit above the same surface');
});

const waterwayModule = await import('../dist/connected-waterway.mjs');

function bankData() {
  const f = fixture();
  const result = addConnectedWaterway(f);
  const rocks = result.group.getObjectByName('PondConnectedBank');
  const moss = result.group.getObjectByName('WaterwayBankMoss');
  const matrix = new THREE.Matrix4();
  const read = (mesh, i) => {
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    mesh.getMatrixAt(i, matrix); matrix.decompose(position, quaternion, scale);
    return {position, scale, radius: Math.max(scale.x, scale.z), minRadius: Math.min(scale.x, scale.z)};
  };
  return {
    rocks, moss, result,
    stones: Array.from({length: rocks.count}, (_, i) => read(rocks, i)),
    caps: Array.from({length: moss.count}, (_, i) => read(moss, i)),
  };
}
const flat = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);

test('the pond rim is deterministic and keeps its names, colours and shadows', () => {
  const first = bankData(), second = bankData();
  assert.deepEqual([...first.rocks.instanceMatrix.array], [...second.rocks.instanceMatrix.array]);
  assert.deepEqual([...first.moss.instanceMatrix.array].slice(0, first.moss.count * 16), [...second.moss.instanceMatrix.array].slice(0, second.moss.count * 16));
  assert.equal(first.rocks.name, 'PondConnectedBank');
  assert.equal(first.moss.name, 'WaterwayBankMoss');
  assert.ok(first.rocks.instanceColor && first.rocks.instanceColor.count >= first.rocks.count);
  assert.equal(first.rocks.castShadow && first.rocks.receiveShadow, true);
  assert.equal(first.moss.receiveShadow, true);
});

test('rim stones vary clearly in size, stay under .26, and sit on the oval', () => {
  const {stones} = bankData();
  const radii = stones.map(s => s.radius);
  assert.ok(Math.max(...radii) <= .26 + 1e-6, `largest ${Math.max(...radii)}`);
  assert.ok(Math.max(...radii) >= 1.5 * Math.min(...radii), `sizes ${Math.min(...radii)}..${Math.max(...radii)}`);
  assert.ok(Math.min(...radii) >= .12);
  const e = waterwayModule.waterwayEllipse;
  assert.ok(e, 'waterwayEllipse is exported');
  const c = Math.cos(e.rotation), s = Math.sin(e.rotation);
  for (const {position: p} of stones) {
    const dx = p.x - e.center.x, dz = p.z - e.center.z;
    const r = ((c * dx + s * dz) / e.radiusX) ** 2 + ((-s * dx + c * dz) / e.radiusZ) ** 2;
    assert.ok(Math.abs(r - 1) < .003, 'on the shoreline');
  }
});

test('rim spacing varies but the loop closes without a gap, and neighbours overlap', () => {
  const {stones} = bankData();
  const gaps = stones.map((stone, i) => flat(stone, stones[(i + 1) % stones.length]));
  assert.ok(Math.max(...gaps) < .38, `largest step ${Math.max(...gaps)} (including the closing step)`);
  assert.ok(Math.max(...gaps) > 1.25 * Math.min(...gaps), 'spacing is irregular');
  stones.forEach((stone, i) => {
    const next = stones[(i + 1) % stones.length];
    assert.ok(gaps[i] < stone.minRadius + next.minRadius, `stones ${i} and ${i + 1} overlap`);
  });
});

test('8 to 12 moss caps sit on rim stones at irregular intervals with varied scale', () => {
  const {stones, caps} = bankData();
  assert.ok(caps.length >= 8 && caps.length <= 12, `${caps.length} caps`);
  const indices = caps.map(cap => stones.findIndex(stone => flat(stone, cap) < 1e-4));
  assert.ok(indices.every(index => index >= 0), 'each cap rests on a stone');
  assert.equal(new Set(indices).size, indices.length);
  const sorted = [...indices].sort((a, b) => a - b);
  const intervals = sorted.map((index, i) => (sorted[(i + 1) % sorted.length] - index + stones.length) % stones.length);
  assert.ok(new Set(intervals).size > 2, `intervals ${intervals}`);
  assert.ok(Math.max(...caps.map(c => c.radius)) > 1.2 * Math.min(...caps.map(c => c.radius)), 'varied cap scale');
});
