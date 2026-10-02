import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
test('every garden destination has matching readable content', () => {
  for (const place of ['projects','experience','about','toolkit','contact']) {
    assert.match(html, new RegExp(`data-open="${place}"`));
    assert.match(html, new RegExp(`data-panel="${place}"`));
  }
});
test('all directly referenced local page assets are present', () => {
  for (const [,value] of html.matchAll(/(?:src|href)="(\.\/[^"?#]*)/g)) {
    assert.ok(existsSync(new URL('../dist/' + value, import.meta.url)), value);
  }
});
test('CV and contact stay available without map discovery', () => {
  assert.match(html, /id="destinations"/);
  assert.match(html, /<noscript>/);
  assert.match(html, /mailto:hydrolysis4re@gmail.com/);
  assert.match(html, /href="https:\/\/github.com\/Senter44"/);
  assert.ok(existsSync(new URL('../dist/assets/thanasorn-techasen-cv.pdf', import.meta.url)));
});
test('light and dark modes are available without changing the 3D scene', () => {
  assert.match(html, /id="theme-toggle"/);
  assert.match(html, /src="\.\/theme-init\.js\?v=1"/);
  assert.match(html, /href="\.\/theme\.css\?v=1"/);
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  assert.match(main, /theme-state\.mjs/);
});
test('language dropdown offers English and Thai with an accessible label', () => {
  assert.match(html, /<label[^>]*for="language-select"/);
  assert.match(html, /<select id="language-select"/);
  assert.match(html, /<option value="en"[^>]*>English<\/option>/);
  assert.match(html, /<option value="th"[^>]*>ไทย<\/option>/);
  assert.match(html, /src="\.\/language-init\.js\?v=1"/);
  assert.match(html, /href="\.\/language\.css\?v=7"/);
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  assert.match(main, /i18n\.mjs\?v=2/);
  assert.match(main, /applyLanguage\(languageSelect\.value\)/);
});
test('language choices remain outside the 3D garden and before view controls', () => {
  assert.ok(html.indexOf('class="language-switch"') < html.indexOf('class="view-switch"'));
  assert.ok(html.indexOf('id="language-select"') < html.indexOf('class="garden-layout"'));
  assert.doesNotMatch(html, /class="language-stone/);
});
test('garden text labels appear only for hover or keyboard focus', () => {
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /\.place-label\s*\{[^}]*opacity:\s*0/s);
  assert.match(css, /\.place:hover \.place-label/);
  assert.match(css, /\.place:focus-visible \.place-label/);
  assert.match(css, /\.place\.is-hovered \.place-label/);
  assert.match(css, /@media\s*\(hover:\s*none\)/);
  assert.match(html, /three-garden\.css\?v=18/);
});
test('five destinations remain available outside the garden', () => {
  const menu = html.match(/<nav id="destinations"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(menu);
  const buttons = [...menu.matchAll(/<button data-open="([^"]+)">/g)];
  assert.deepEqual(buttons.map(([, place]) => place), ['projects', 'experience', 'about', 'toolkit', 'contact']);
});
test('reference artwork is available as local image assets', () => {
  const sceneCss = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  for (const asset of ['stone-stack-reference.png', 'yin-yang-reference.png']) {
    assert.ok((html + sceneCss).includes('./assets/' + asset));
    const bytes = readFileSync(new URL(`../dist/assets/${asset}`, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  }
});
test('reset and motion are always-available independent stone buttons', () => {
  assert.match(html, /<div id="garden-actions"[^>]*role="group"[^>]*aria-label="Controls">/);
  assert.doesNotMatch(html, /id="garden-actions"[^>]*hidden/);
  assert.match(html, /<button id="reset-view"[^>]*class="control-stone"[^>]*>/);
  assert.match(html, /<button id="garden-motion"[^>]*class="control-stone"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(html, /id="garden-controls-toggle"/);
});
test('the four-stone stack has two decorative base stones and no visible controls caption', () => {
  const stack = html.match(/<div id="garden-actions"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(stack);
  assert.equal([...stack.matchAll(/<button /g)].length, 2);
  assert.equal([...stack.matchAll(/<span class="foundation-stone [^"]+" aria-hidden="true">/g)].length, 2);
  assert.doesNotMatch(stack, /control-caption|controls-label|>Controls</);
});

test('the stone stack is compact with smaller decorative stones and usable button targets', () => {
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  const rule = selector => css.split(/\r?\n/).find(line => line.startsWith(selector + '{'))?.split('{')[1]?.split('}')[0] ?? '';
  const pixels = (selector, property) => Number(rule(selector).match(new RegExp(property + ':(\\d+)px'))?.[1]);
  const topWidth = pixels('.scene-controls .control-stone', 'width');
  const secondWidth = pixels('.scene-controls #garden-motion', 'width');
  const thirdWidth = pixels('.foundation-stone', 'width');
  const baseWidth = pixels('.foundation-stone-base', 'width');
  assert.ok(topWidth <= 120 && secondWidth <= 120, 'Main controls should not dominate the garden');
  assert.ok(thirdWidth < Math.min(topWidth, secondWidth) && baseWidth < thirdWidth, 'Lower stones taper down beneath the controls');
  assert.ok(pixels('.scene-controls .control-stone', 'height') >= 44, 'Compact artwork must keep usable click targets');
});

test('Yin–Yang portfolio trigger controls a vertical list of all five topics', () => {
  assert.match(html, /id="garden-menu-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="garden-menu"/);
  assert.match(html, /id="garden-menu-toggle"[^>]*>[\s\S]*?<img class="yin-yang"[^>]*alt=""[^>]*aria-hidden="true">[\s\S]*?<span class="navigation-caption">Explore portfolio<\/span>/);
  const menu = html.match(/<nav id="garden-menu"[^>]*hidden>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(menu);
  assert.deepEqual([...menu.matchAll(/data-open="([^"]+)"/g)].map(([, place]) => place), ['projects', 'experience', 'about', 'toolkit', 'contact']);
});
test('flyout buttons work by hover, focus, click, and Escape', () => {
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  for (const action of ['pointerenter', 'pointerleave', 'focusin', 'focusout', 'click', 'Escape']) assert.match(main, new RegExp(action));
});
test('the complete Three.js import graph is vendored locally',()=>{
  const root=new URL('../dist/',import.meta.url);
  const seen=new Set();
  function visit(url){
    if(seen.has(url.href))return;
    seen.add(url.href);
    assert.ok(existsSync(url),url.href);
    const source=readFileSync(url,'utf8');
    for(const [,specifier] of source.matchAll(/^[ \t]*(?:import|export)\s+(?:[^;]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)){
      const target=specifier==='three'?new URL('vendor/three.module.js',root):specifier.startsWith('three/addons/')?new URL('vendor/addons/'+specifier.slice(13),root):new URL(specifier,url);
      target.search='';
      visit(target);
    }
  }
  visit(new URL('scene.js',root));
  assert.ok(seen.size>=7);
  for(const asset of ['assets/garden.glb','bamboo-3d/bamboo.glb'])assert.ok(existsSync(new URL(asset,root)),asset);
});

test('changed scene detail modules use revisioned URLs for returning visitors', () => {
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  const diorama = readFileSync(new URL('../dist/detail-diorama.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(scene, /scene-details\.js\?v=4/);
  assert.match(scene, /focus-details\.js\?v=4/);
  assert.match(scene, /detail-diorama\.js\?v=2/);
  assert.match(diorama, /detail-layout\.mjs\?v=2/);
  assert.match(main, /scene\.js\?v=10/);
  assert.match(scene, /tree-wind\.mjs\?v=4/);
  assert.match(scene, /Perimeter_Weathered_silver_brown_bark/);
  assert.doesNotMatch(scene, /wind-leaves\.mjs/);
  assert.match(html, /main\.js\?v=three-19/);
});


test('high-detail preview keeps its photographic stone maps local and web-sized', () => {
  for (const name of ['rock_01_diff_1k.jpg', 'rock_01_nor_gl_1k.jpg', 'mossy_rock_diff_1k.jpg', 'mossy_rock_nor_gl_1k.jpg']) {
    const path = new URL(`../dist/assets/materials/${name}`, import.meta.url);
    assert.ok(existsSync(path), name);
    assert.ok(statSync(path).size < 2_000_000, name);
    const bytes = readFileSync(path);
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);
  }
});
