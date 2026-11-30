import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as stationLayout from '../dist/station-layout.mjs?v=4';
import {gardenGroundcoverPlan} from '../dist/detail-layout.mjs';
import {journeyMainStones} from '../dist/journey-route.mjs';
import {defaultCameraPose} from '../dist/camera-pose.mjs';
import {isInGardenPond, isInShishiPool} from '../dist/connected-waterway.mjs';

const {stationAnchors} = stationLayout;

test('station anchors follow the authored layout of the illustrated garden', () => {
  assert.deepEqual(stationAnchors.toolkit, [-4, 2.2, -2], '04 pavilion');
  assert.deepEqual(stationAnchors.projects, [3, 2.75, -2], '01 rock island');
  assert.deepEqual(stationAnchors.about, [-4, 2.3, 2.7], '03 moss lawn with the shishi-odoshi');
  assert.deepEqual(stationAnchors.contact, [4, .35, 2.45], '05 pond');
  assert.deepEqual(stationAnchors.experience, [journeyMainStones[4].x, .25, journeyMainStones[4].z], '02 on the fifth stone');
  assert.ok(isInGardenPond(stationAnchors.contact[0], stationAnchors.contact[2]), '05 marker floats over the pond');
  assert.ok(!isInShishiPool(stationAnchors.about[0], stationAnchors.about[2]), '03 marker stands on the lawn, beside its pool');
});

test('seen from the default camera, each station sits in its corner of the picture', () => {
  for (const aspect of [1.6, 1.9, 2.3]) {
    const pose = defaultCameraPose(false);
    const camera = new THREE.PerspectiveCamera(40, aspect, .1, 150);
    camera.position.set(...pose.position);
    camera.lookAt(new THREE.Vector3(...pose.target));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const screen = place => new THREE.Vector3(...stationAnchors[place]).project(camera);
    const {toolkit, projects, about, contact, experience} = Object.fromEntries(
      Object.keys(stationAnchors).map(place => [place, screen(place)]));
    assert.ok(toolkit.x < 0 && toolkit.y > 0, `04 top left at ${aspect}`);
    assert.ok(projects.x > 0 && projects.y > 0, `01 top right at ${aspect}`);
    assert.ok(about.x < 0 && about.y < 0, `03 bottom left at ${aspect}`);
    assert.ok(contact.x > 0 && contact.y < 0, `05 bottom right at ${aspect}`);
    assert.ok(Math.abs(experience.x) < .35, `02 in the middle at ${aspect}`);
    for (const point of [toolkit, projects, about, contact, experience]) {
      assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `every marker is on screen at ${aspect}`);
    }
  }
});

test('the station swap is gone: the module only describes anchors', () => {
  assert.deepEqual(Object.keys(stationLayout), ['stationAnchors']);
  assert.ok(Object.isFrozen(stationAnchors));
  for (const anchor of Object.values(stationAnchors)) assert.ok(Object.isFrozen(anchor));
});

test('station landscaping stays at the authored landmarks', () => {
  const plan = gardenGroundcoverPlan();
  assert.ok(plan.projects.every(p => p.x > 0 && p.z < 0), 'rock island planting stays top right');
  assert.ok(plan.about.every(p => p.x < -1 && p.z > 0), 'lawn planting stays bottom left');
  assert.ok(plan.contact.every(p => p.x > 1 && p.z > 0), 'pond planting stays bottom right');
});

test('the live scene keeps the fountain on the lawn and uses the shared anchors', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  const details = readFileSync(new URL('../dist/scene-details.js', import.meta.url), 'utf8');
  assert.match(scene, /station-layout\.mjs\?v=4/);
  assert.doesNotMatch(scene, /swapGardenStations/);
  assert.match(scene, /Object\.entries\(stationAnchors\)/);
  assert.match(scene, /fountain\.name\s*=\s*'AboutFountain'/);
  assert.match(scene, /fountain\.add\(bambooRoot\)/);
  assert.match(scene, /fountain\.add\(basin\)/);
  assert.match(scene, /fountain\.add\(mesh\);rings\.push\(mesh\)/);
  assert.match(scene, /outlet\.getWorldPosition\(mouth\);feeder\.getWorldPosition\(start\)/);
  assert.match(details, /stationAnchors\.projects/);
  assert.match(details, /stationAnchors\.about/);
});
