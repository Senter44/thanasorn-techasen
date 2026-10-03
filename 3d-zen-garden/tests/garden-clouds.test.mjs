import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('three-garden.css');
const main = read('main.js');

test('the garden no longer renders or animates decorative clouds', () => {
  assert.doesNotMatch(html, /garden-sky|sky-cloud|cloud-reference/);
  assert.doesNotMatch(css, /garden-sky|sky-cloud|cloud-drift|cloud-reference/);
  assert.doesNotMatch(main, /cloudMotion/);
});

test('removing clouds preserves the Yin-Yang day-night switch and scene motion', () => {
  assert.match(html, /id="garden-time-toggle"/);
  assert.match(html, /yin-yang-reference\.png/);
  assert.match(main, /garden\?\.setTimeOfDay\(gardenTime\)/);
  assert.match(main, /garden\?\.setActive\(animate\)/);
  assert.match(css, /data-time-of-day='night'/);
});
