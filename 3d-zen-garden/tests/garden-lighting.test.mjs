import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createGardenLighting} from '../dist/garden-lighting.mjs';
import {toggleGardenTime} from '../dist/garden-state.mjs';

function fixture(withLanterns = true) {
  const scene = new THREE.Scene();
  const hemisphere = new THREE.HemisphereLight();
  const sunlight = new THREE.DirectionalLight();
  const fillLight = new THREE.DirectionalLight();
  const shadowMaterial = new THREE.ShadowMaterial();
  const renderer = {toneMappingExposure: 1};
  const paper = new THREE.MeshStandardMaterial({emissive: 0x664022, emissiveIntensity: .45});
  if (withLanterns) {
    const pavilion = new THREE.Group();
    pavilion.position.set(-4, 0, -1);
    for (const x of [-1.26, 1.26]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), paper);
      mesh.name = 'LanternWarmPaper';
      mesh.position.set(x, 2.15, .07);
      pavilion.add(mesh);
    }
    scene.add(pavilion);
  }
  const lighting = createGardenLighting({scene, renderer, hemisphere, sunlight, fillLight, shadowMaterial});
  return {scene, hemisphere, sunlight, fillLight, shadowMaterial, renderer, paper, lighting};
}

const snapshot = f => [f.hemisphere.color.getHex(), f.hemisphere.groundColor.getHex(), f.hemisphere.intensity,
  f.sunlight.color.getHex(), f.sunlight.intensity, f.fillLight.color.getHex(), f.fillLight.intensity,
  f.shadowMaterial.opacity, f.renderer.toneMappingExposure, f.paper.emissive.getHex(), f.paper.emissiveIntensity];

test('day and night toggle reversibly with a safe default', () => {
  assert.equal(toggleGardenTime('day'), 'night');
  assert.equal(toggleGardenTime('night'), 'day');
  assert.equal(toggleGardenTime(undefined), 'night');
});

test('night provides softer cool moonlight and warm local lantern illumination', () => {
  const f = fixture();
  const dayKey = f.sunlight.intensity;
  const dayAmbient = f.hemisphere.intensity;
  assert.equal(dayKey, 2.25);
  f.lighting.setTimeOfDay('night');
  assert.ok(f.sunlight.intensity < dayKey);
  assert.ok(f.hemisphere.intensity < dayAmbient);
  assert.ok(f.sunlight.color.b > f.sunlight.color.r);
  assert.ok(f.paper.emissiveIntensity > .45);
  const lanterns = f.scene.children.filter(o => o.isPointLight);
  assert.equal(lanterns.length, 2);
  for (const light of lanterns) {
    assert.equal(light.visible, true);
    assert.ok(light.intensity > 0);
    assert.ok(light.color.r > light.color.b);
    assert.equal(light.castShadow, false, 'avoid extra mobile shadow passes');
    assert.ok(light.position.x < -2 && light.position.z < 0, 'follow transformed lantern positions');
  }
});

test('returning to day restores the original palette without accumulating lights', () => {
  const f = fixture();
  const original = snapshot(f);
  const count = f.scene.children.length;
  for (let i = 0; i < 5; i++) {
    f.lighting.setTimeOfDay('night');
    f.lighting.setTimeOfDay('day');
    assert.deepEqual(snapshot(f), original);
    assert.equal(f.scene.children.length, count);
  }
  for (const light of f.scene.children.filter(o => o.isPointLight)) {
    assert.equal(light.visible, false);
    assert.equal(light.intensity, 0);
  }
});

test('invalid time resets to day and scenes without lanterns still switch safely', () => {
  const f = fixture(false);
  const original = snapshot(f);
  f.lighting.setTimeOfDay('night');
  f.lighting.setTimeOfDay('invalid');
  assert.deepEqual(snapshot(f), original);
});
