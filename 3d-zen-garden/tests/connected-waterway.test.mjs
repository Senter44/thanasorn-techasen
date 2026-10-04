import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {addConnectedWaterway, isInWaterway, waterwayOutline, waterwayHeight} from '../dist/connected-waterway.mjs';

function fixture() {
  const scene = new THREE.Scene();
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), new THREE.MeshPhysicalMaterial({color: 0x649783}));
  pond.name = 'PondWater'; pond.userData.destination = 'contact'; scene.add(pond);
  const bank = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial({color: 0x778877}));
  bank.name = 'Pond_Weathered_basalt_00'; bank.userData.destination = 'contact'; scene.add(bank);
  const basin = new THREE.Mesh(new THREE.TorusGeometry(.92, .18, 12, 48), new THREE.MeshStandardMaterial());
  basin.rotation.x = Math.PI / 2; basin.position.set(2.05, .23, -2); basin.userData.destination = 'about'; scene.add(basin);
  const bridge = new THREE.Group(); bridge.name = 'DetailedPondBridge'; scene.add(bridge);
  const path = new THREE.Group(); path.name = 'DetailedJourneyPath'; scene.add(path);
  const lanterns = new THREE.Group(); lanterns.name = 'CornerStoneLanterns'; scene.add(lanterns);
  const selectable = [pond, bank, basin];
  return {scene, pond, bank, basin, bridge, path, lanterns, selectable};
}

test('the enlarged pond and curved stream form one outline clear of the stepping path', () => {
  const outline = waterwayOutline();
  assert.ok(outline.length >= 100);
  assert.ok(Math.abs(THREE.ShapeUtils.area(outline)) > 8, 'larger than the original small pond');
  assert.ok(Math.abs(THREE.ShapeUtils.area(outline)) < 15, 'retain garden green space');
  assert.ok(outline.every(p => p.x > 1.65 && p.x < 6.3 && p.y > -1.5 && p.y < 4));
  for (const [x, z] of [[2.05,-1.2],[2.35,-.55],[2.85,0],[3.3,.65],[4,1.4],[4,2.5],[4.5,3.3]]) {
    assert.equal(isInWaterway(x, z), true, `continuous water at ${x},${z}`);
  }
  for (const [x, z] of [[.95,1.16],[1.35,1.92],[1.2,2.77],[.63,3.53]]) {
    for (const dx of [-.55, .55]) assert.equal(isInWaterway(x + dx, z), false, 'keep the path clear');
  }
  assert.equal(isInWaterway(6.5, .5), false, 'right tree bank stays green');
  assert.equal(isInWaterway(-4, 2.7), false, 'station 01 stays unchanged');
});

test('the channel descends continuously from the raised bamboo basin to the pond', () => {
  assert.equal(waterwayHeight(-1.4), .2);
  assert.ok(Math.abs(waterwayHeight(2.5) - .083) < 1e-6);
  let previous = .2;
  for (let z = -1.4; z < 3.9; z += .05) {
    const height = waterwayHeight(z);
    assert.ok(height <= previous + 1e-8 && height >= .083);
    assert.ok(previous - height < .015);
    previous = height;
  }
});

test('the main pond follows a true ellipse apart from its small stream inlet', () => {
  const pondShore = waterwayOutline().filter(p => p.y >= 1.5);
  assert.ok(pondShore.length > 60);
  for (const point of pondShore) {
    const radius = ((point.x - 4.25) / 1.85) ** 2 + ((point.y - 2.45) / 1.25) ** 2;
    assert.ok(Math.abs(radius - 1) < .002, `oval shoreline at ${point.x},${point.y}`);
  }
  assert.equal(isInWaterway(4.25, 2.45), true);
  assert.equal(isInWaterway(4.25, 3.8), false);
});

test('old closed pond edges are hidden and replaced by a connected, selectable water surface', () => {
  const f = fixture();
  const result = addConnectedWaterway(f);
  assert.equal(f.pond.visible, false);
  assert.equal(f.bank.visible, false);
  assert.ok(!f.selectable.includes(f.pond) && !f.selectable.includes(f.bank), 'hidden banks must not intercept clicks');
  assert.ok(f.selectable.includes(result.water));
  assert.equal(result.water.userData.destination, 'contact');
  assert.equal(f.basin.userData.destination, 'about');
  assert.ok(f.basin.geometry.parameters.arc < Math.PI * 2, 'open the basin rim toward the stream');
  const positions = result.water.geometry.attributes.position;
  assert.ok([...positions.array].every(Number.isFinite));
  for (let i = 0; i < positions.count; i++) assert.ok(Math.abs(positions.getY(i) - waterwayHeight(positions.getZ(i))) < 1e-5);
  assert.equal(result.water.castShadow, false);
  const bank = result.group.getObjectByName('PondConnectedBank');
  assert.ok(bank?.isInstancedMesh && bank.count > 30 && bank.count < 110);
  assert.equal(bank.castShadow, true);
  assert.equal(result.group.getObjectByName('WaterwayBed').castShadow, false);
  assert.equal(f.path.visible, true);
  assert.deepEqual(f.path.position.toArray(), [0, 0, 0]);
  assert.equal(f.lanterns.visible, true);
  assert.ok(f.bridge.scale.x > 1, 'the original bridge reaches the wider banks');
  const count = f.scene.children.length;
  assert.equal(addConnectedWaterway(f), result);
  assert.equal(f.scene.children.length, count);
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

test('real raycasts still distinguish station 03 from the expanded station 05 water', () => {
  const f = fixture();
  addConnectedWaterway(f);
  f.scene.updateMatrixWorld(true);
  const down = new THREE.Vector3(0, -1, 0);
  const pondHit = new THREE.Raycaster(new THREE.Vector3(4, 10, 2.5), down).intersectObjects(f.selectable, false)[0];
  const basinHit = new THREE.Raycaster(new THREE.Vector3(2.97, 10, -2), down).intersectObjects(f.selectable, false)[0];
  assert.equal(pondHit?.object.userData.destination, 'contact');
  assert.equal(basinHit?.object.userData.destination, 'about');
  assert.equal(new THREE.Raycaster(new THREE.Vector3(1.35, 10, 1.92), down).intersectObjects(f.selectable, false).length, 0);
});

test('only channel ferns are hidden and missing decorative bridge/material assets are optional', () => {
  const f = fixture();
  f.bridge.removeFromParent();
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
  assert.equal(f.selectable.length, 3);
});

test('the waterway is built after the station swap and updated only with scene motion', () => {
  const source = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(source, /connected-waterway\.mjs\?v=2/);
  assert.ok(source.indexOf('addConnectedWaterway({scene,pond,basin,selectable})') > source.indexOf('swapGardenStations(scene)'));
  assert.match(source, /waterway\?\.setTime\(elapsed\)/);
});
