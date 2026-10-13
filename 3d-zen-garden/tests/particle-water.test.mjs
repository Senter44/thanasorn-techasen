import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the garden integrates particle water instead of just offering it in a separate iframe', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(scene, /createParticleWater/, 'install the actual particle solver in the garden scene');
  assert.match(scene, /fluid\.step\(dt\)/, 'step physics only while garden motion is active');
  assert.match(scene, /fluid\?\.dispose\(\)/, 'release the separate GPU device on disposal');
  assert.match(scene, /feedStream\.visible=!*fluid/, 'hide the illustrative stream when physics is active');
});

test('the garden describes particle water and an explicit compatibility fallback', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="fluid-status"/);
  assert.match(html, /particle-based water/);
});
