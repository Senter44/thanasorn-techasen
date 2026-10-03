import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync, existsSync} from 'node:fs';

const read = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('three-garden.css');
const main = read('main.js');

test('decorative clouds stay behind the garden and cannot intercept its controls', () => {
  assert.match(html, /class="garden-sky" aria-hidden="true"/);
  assert.equal([...html.matchAll(/class="sky-cloud sky-cloud-/g)].length, 1);
  assert.ok(html.indexOf('class="garden-sky"') < html.indexOf('<canvas id="garden-canvas"'));
  assert.match(css, /\.garden-sky\{[^}]*pointer-events:none[^}]*z-index:0/);
  assert.match(css, /#garden-canvas\{z-index:1\}/);
});

test('the single cloud stays beside Yin-Yang instead of spreading across the sky', () => {
  assert.match(css, /\.sky-cloud-one\{top:20px;left:132px;width:100px/);
  assert.match(css, /@media\(max-width:520px\)\{\.sky-cloud-one\{top:12px;left:118px;width:78px\}/);
  assert.doesNotMatch(css, /\.sky-cloud-(?:two|three)/);
  assert.match(css, /translate\(-4px,0\)/);
  assert.match(css, /translate\(6px,-4px\)/);
});

test('day clouds are soft white and night clouds reveal the red reference artwork', () => {
  assert.match(css, /\.sky-cloud\{[^}]*cloud-reference-v1\.png[^}]*filter:brightness\(0\) invert\(1\)/);
  assert.match(css, /data-time-of-day='night'\] \.sky-cloud\{[^}]*filter:none/);
});

test('cloud drift follows pause, visibility, modal state, and reduced motion', () => {
  assert.match(main, /const animate = shouldAnimate\(state, visible\) && !physicsDialog\.open/);
  assert.match(main, /garden\?\.setActive\(animate\)/);
  assert.match(main, /gardenMap\.dataset\.cloudMotion = animate \? 'running' : 'paused'/);
  assert.match(css, /\.sky-cloud\{[^}]*animation-play-state:paused/);
  assert.match(css, /data-cloud-motion='running'\] \.sky-cloud\{animation-play-state:running\}/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[^}]*\.sky-cloud\{animation:none/);
});

test('the reference cloud is a local transparent web-sized PNG', () => {
  const path = new URL('../dist/assets/cloud-reference-v1.png', import.meta.url);
  assert.ok(existsSync(path), 'night cloud sprite is installed in the site');
  const bytes = readFileSync(path);
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  assert.equal(bytes[25], 6, 'RGBA sprite preserves its transparent background');
  assert.ok(statSync(path).size < 4_000_000);
});
