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
test('language selector lists English and Thai and can grow with more options', () => {
  assert.match(html, /<label[^>]*for="language-select"/);
  assert.match(html, /<select id="language-select"[^>]*>/);
  assert.match(html, /<option value="en"[^>]*>English<\/option>/);
  assert.match(html, /<option value="th"[^>]*>ไทย<\/option>/);
  assert.match(html, /src="\.\/language-init\.js\?v=1"/);
  assert.match(html, /href="\.\/language\.css\?v=4"/);
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  assert.match(main, /i18n\.mjs\?v=2/);
  assert.match(main, /languageSelect\.addEventListener\('change'/);
});
test('language selector reads as a dropdown, not a two-state switch', () => {
  const css = readFileSync(new URL('../dist/language.css', import.meta.url), 'utf8');
  assert.match(html, /class="language-field"/);
  assert.match(html, /class="language-chevron" aria-hidden="true"/);
  assert.match(css, /\.language-field select\s*\{[^}]*appearance:\s*none/s);
  assert.doesNotMatch(css, /\.language-switch\s*\{[^}]*border-radius:\s*30px/s);
});
test('language dropdown sits above the portfolio view control', () => {
  const css = readFileSync(new URL('../dist/language.css', import.meta.url), 'utf8');
  assert.ok(html.indexOf('class="language-switch"') < html.indexOf('class="view-switch"'));
  assert.match(css, /\.heading-controls\s*\{[^}]*flex-direction:\s*column/s);
  assert.match(css, /\.heading-controls\s*\{[^}]*align-items:\s*stretch/s);
});
test('garden text labels appear only for hover or keyboard focus', () => {
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /\.place-label\s*\{[^}]*opacity:\s*0/s);
  assert.match(css, /\.place:hover \.place-label/);
  assert.match(css, /\.place:focus-visible \.place-label/);
  assert.match(css, /\.place\.is-hovered \.place-label/);
  assert.match(css, /@media\s*\(hover:\s*none\)/);
  assert.match(html, /three-garden\.css\?v=11/);
});
test('garden has a five-topic menu opened from one bottom-left button', () => {
  const menu = html.match(/<nav id="garden-menu" class="garden-menu" aria-label="Portfolio destinations" hidden>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(menu, 'the garden needs its own expandable menu');
  const buttons = [...menu.matchAll(/<button type="button" data-open="([^"]+)">([\s\S]*?)<\/button>/g)];
  assert.deepEqual(buttons.map(([, place]) => place), ['projects', 'experience', 'about', 'toolkit', 'contact']);
  for (const [index, title] of ['Selected work', 'My journey', 'A little about me', 'Skills & CV', 'Let’s connect'].entries()) {
    assert.match(buttons[index][2], new RegExp(`<strong>${title}</strong>`));
  }
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(html, /<button id="garden-nav-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="garden-menu"/);
  assert.match(html, /<div class="garden-flyout garden-navigation">[\s\S]*?<nav id="garden-menu"/);
  assert.match(css, /\.garden-navigation\s*\{[^}]*margin-right:auto/);
  assert.match(css, /\.garden-menu\s*\{[^}]*position:absolute/);
});
test('garden menu stays a vertical popup, not a horizontal strip', () => {
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /\.garden-menu\s*\{[^}]*display:grid/);
  assert.doesNotMatch(css, /\.garden-menu\{[^}]*overflow-x:auto/);
});
test('reset and motion controls share one expandable bottom-right button', () => {
  const controls = html.match(/<div id="garden-actions"[^>]*hidden>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(controls);
  assert.match(controls, /id="reset-view"/);
  assert.match(controls, /id="garden-motion"/);
  assert.match(html, /<button id="garden-controls-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="garden-actions"/);
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /\.garden-actions\s*\{[^}]*margin-left:auto/);
});
test('the two garden triggers are numbered wayfinding plaques, not recolored pills', () => {
  assert.match(html, /id="garden-nav-toggle"[^>]*><span class="flyout-medallion" aria-hidden="true">05<\/span><span class="flyout-copy">/);
  assert.match(html, /id="garden-controls-toggle"[^>]*><span class="flyout-medallion" aria-hidden="true">02<\/span><span class="flyout-copy">/);
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  const trigger = css.match(/\.scene-controls \.garden-flyout>button\{([^}]*)\}/)?.[1];
  assert.ok(trigger);
  assert.match(trigger, /background:linear-gradient\(/);
  assert.match(trigger, /clip-path:polygon\(/);
  assert.match(css, /\.flyout-medallion\{[^}]*border-radius:50%/);
  assert.match(css, /\.flyout-copy strong\{[^}]*var\(--serif\)/);
});
test('flyout buttons work by hover, focus, click, and Escape', () => {
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  for (const action of ['pointerenter', 'pointerleave', 'focusin', 'focusout', 'click', 'Escape']) assert.match(main, new RegExp(action));
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /\.garden-menu,\.garden-actions-panel\{[^}]*bottom:100%/);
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
  assert.match(html, /main\.js\?v=three-15/);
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
