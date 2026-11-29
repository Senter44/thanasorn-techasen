import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {addCornerLanterns} from '../dist/corner-lanterns.mjs';
import {createGardenLighting} from '../dist/garden-lighting.mjs';

test('four compact lanterns rest on the sand, one inside each garden corner', () => {
  const group = addCornerLanterns(new THREE.Scene());
  assert.equal(group.children.length, 4);
  const quadrants = new Set();
  for (const lantern of group.children) {
    // Measure actual vertices, not the rotated square roof's expanded local AABB.
    const bounds = new THREE.Box3().setFromObject(lantern, true);
    const size = bounds.getSize(new THREE.Vector3());
    quadrants.add(`${Math.sign(lantern.position.x)},${Math.sign(lantern.position.z)}`);
    assert.ok(Math.abs(lantern.position.x) >= 6.7 && Math.abs(lantern.position.z) >= 3.7, `${lantern.name} stands in a corner`);
    // GardenSand is 15.68 x 9.68 with a 1.10 corner radius; the .4 foot must stay on the rounded sand.
    assert.ok(Math.hypot(Math.abs(lantern.position.x) - 6.74, Math.abs(lantern.position.z) - 3.74) + .4 < 1.1, `${lantern.name} stays on the sand`);
    assert.ok(bounds.min.x > -7.84 && bounds.max.x < 7.84);
    assert.ok(bounds.min.z > -4.84 && bounds.max.z < 4.84);
    assert.ok(bounds.min.y >= 0 && bounds.min.y < .05, 'bases sit on the sand');
    assert.ok(size.y > 1.2 && size.y < 1.9, 'smaller than the pavilion and trees');
    assert.ok(size.x < 1.3 && size.z < 1.3);
  }
  assert.equal(quadrants.size, 4);
});

test('lanterns have a carved pedestal, open chamber, curved roof and finial', () => {
  const group = addCornerLanterns(new THREE.Scene());
  for (const lantern of group.children) {
    for (const name of ['LanternFoot', 'LanternPedestal', 'LanternRoof', 'LanternFinial', 'CornerLanternWarmCore']) {
      assert.ok(lantern.getObjectByName(name)?.isMesh, name);
    }
    const posts = lantern.children.filter(o => o.name === 'LanternWindowPost');
    assert.equal(posts.length, 4, 'four open sides, not an opaque solid chamber');
    const roof = lantern.getObjectByName('LanternRoof');
    const core = lantern.getObjectByName('CornerLanternWarmCore');
    const roofBounds = new THREE.Box3().setFromObject(roof);
    const coreBounds = new THREE.Box3().setFromObject(core);
    assert.ok(roofBounds.min.y >= coreBounds.max.y - .01);
    assert.ok(roofBounds.getSize(new THREE.Vector3()).x > coreBounds.getSize(new THREE.Vector3()).x * 2);
    assert.equal(core.castShadow, false, 'the luminous interior does not cast a solid shadow');
    lantern.traverse(o => {
      if (!o.isMesh) return;
      assert.equal(o.userData.destination, undefined, 'decoration does not replace portfolio stations');
      assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));
      if (o !== core) {
        assert.equal(o.castShadow, true);
        assert.equal(o.receiveShadow, true);
      }
    });
  }
});

test('weathered stone maps and geometry are shared to keep four lanterns lightweight', () => {
  const scene = new THREE.Scene();
  const group = addCornerLanterns(scene);
  assert.equal(addCornerLanterns(scene), group, 'installation is idempotent');
  assert.equal(scene.children.length, 1);
  const roofs = group.children.map(o => o.getObjectByName('LanternRoof'));
  assert.ok(roofs.every(o => o.geometry === roofs[0].geometry && o.material === roofs[0].material));
  const {map, bumpMap, roughness} = roofs[0].material;
  assert.ok(map?.isDataTexture && bumpMap?.isDataTexture);
  assert.equal(map.colorSpace, THREE.SRGBColorSpace);
  assert.ok(roughness >= .85);
  assert.ok(new Set(map.image.data).size > 40, 'real grain variation, not a flat color');
  let triangles = 0;
  group.children[0].traverse(o => {
    if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  assert.ok(triangles < 4000, `per lantern triangle budget: ${triangles}`);
});

test('night lights all four corner lanterns alongside the existing pavilion pair', () => {
  const scene = new THREE.Scene();
  const group = addCornerLanterns(scene);
  const pavilion = new THREE.Group();
  pavilion.position.set(-4, 0, -1);
  for (const x of [-1.26, 1.26]) {
    const paper = new THREE.Mesh(new THREE.BoxGeometry(.2, .35, .2), new THREE.MeshStandardMaterial({emissive: 0x664022, emissiveIntensity: .45}));
    paper.name = 'LanternWarmPaper';
    paper.position.set(x, 2.15, .07);
    pavilion.add(paper);
  }
  scene.add(pavilion);
  const lighting = createGardenLighting({scene, renderer: {toneMappingExposure: 1},
    hemisphere: new THREE.HemisphereLight(), sunlight: new THREE.DirectionalLight(),
    fillLight: new THREE.DirectionalLight(), shadowMaterial: new THREE.ShadowMaterial()});
  const lights = scene.children.filter(o => o.isPointLight);
  const cornerLights = lights.filter(o => o.name === 'CornerLanternLight');
  assert.equal(lights.length, 6);
  assert.equal(cornerLights.length, 4);
  const core = group.children[0].getObjectByName('CornerLanternWarmCore');
  const dayEmission = [core.material.emissive.getHex(), core.material.emissiveIntensity];
  for (let cycle = 0; cycle < 3; cycle++) {
    lighting.setTimeOfDay('night');
    assert.ok(core.material.emissiveIntensity > dayEmission[1]);
    for (const light of lights) {
      assert.equal(light.visible, true);
      assert.ok(light.intensity > 0 && light.distance > 0 && light.distance <= 4.5);
      assert.ok(light.color.r > light.color.b);
      assert.equal(light.castShadow, false, 'no extra shadow rendering passes');
    }
    for (const [index, light] of cornerLights.entries()) {
      const center = group.children[index].getObjectByName('CornerLanternWarmCore').getWorldPosition(new THREE.Vector3());
      assert.ok(light.position.distanceTo(center) < .2, 'light follows the real chamber');
    }
    lighting.setTimeOfDay('day');
    assert.deepEqual([core.material.emissive.getHex(), core.material.emissiveIntensity], dayEmission);
    assert.ok(lights.every(o => !o.visible && o.intensity === 0));
    assert.equal(scene.children.filter(o => o.isPointLight).length, 6);
  }
});

test('the live scene adds corner lanterns before collecting the day/night lights', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(scene, /corner-lanterns\.mjs\?v=3/);
  assert.match(scene, /garden-lighting\.mjs\?v=2/);
  const insertion = scene.indexOf('addCornerLanterns(scene)');
  assert.ok(insertion > scene.indexOf('addDetailedDiorama(scene)'));
  assert.ok(insertion < scene.indexOf('const lighting=createGardenLighting'));
});

test('BackLeft stands in its corner clear of the maple trunk, and FrontRight is scaled down', () => {
  const group = addCornerLanterns(new THREE.Scene());
  const byName = name => group.getObjectByName(`CornerLantern${name}`);
  assert.deepEqual([byName('BackLeft').position.x, byName('BackLeft').position.z], [-7.1, -4.15]);
  // PerimeterMapleLeft's trunk (radius .17) is at (-6.85,-3.48); the lantern foot has radius .4.
  assert.ok(Math.hypot(byName('BackLeft').position.x + 6.85, byName('BackLeft').position.z + 3.48) > .4 + .17, 'the foot clears the trunk');
  assert.deepEqual([byName('FrontRight').position.x, byName('FrontRight').position.z], [6.95, 3.9]);
  const height = name => new THREE.Box3().setFromObject(byName(name), true).getSize(new THREE.Vector3()).y;
  for (const other of ['BackLeft', 'BackRight', 'FrontLeft']) {
    assert.ok(height('FrontRight') < height(other) * .8, `FrontRight is smaller than ${other}`);
  }
  assert.ok(Math.abs(byName('FrontRight').scale.x - .78) < 1e-9, 'the object is scaled, not the geometry');
  const roofs = group.children.map(o => o.getObjectByName('LanternRoof'));
  assert.ok(roofs.every(o => o.geometry === roofs[0].geometry), 'geometry stays shared');
});
