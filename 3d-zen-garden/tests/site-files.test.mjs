import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
test('every garden destination has matching readable content', () => {
  for (const place of ['projects','experience','about','toolkit','contact','learning']) {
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
  assert.match(html, /href="\.\/theme\.css\?v=2"/);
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
  assert.match(main, /i18n\.mjs\?v=9/);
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
  assert.match(html, /three-garden\.css\?v=23/);
});
test('six destinations remain available outside the garden', () => {
  const menu = html.match(/<nav id="destinations"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(menu);
  const buttons = [...menu.matchAll(/<button data-open="([^"]+)">/g)];
  assert.deepEqual(buttons.map(([, place]) => place), ['projects', 'experience', 'about', 'toolkit', 'contact', 'learning']);
});
test('Yin–Yang reference artwork is available as a local image asset', () => {
  const sceneCss = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  for (const asset of ['yin-yang-reference.png']) {
    assert.ok((html + sceneCss).includes('./assets/' + asset));
    const bytes = readFileSync(new URL(`../dist/assets/${asset}`, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  }
});
test('reset and motion are always-available standard buttons', () => {
  assert.match(html, /<div id="garden-actions"[^>]*role="group"[^>]*aria-label="Controls">/);
  assert.doesNotMatch(html, /id="garden-actions"[^>]*hidden/);
  assert.match(html, /<button id="reset-view" type="button">Reset view<\/button>/);
  assert.match(html, /<button id="garden-motion" type="button" aria-pressed="false">/);
  assert.doesNotMatch(html, /id="garden-controls-toggle"/);
});
test('normal controls have no stone artwork or visible controls caption', () => {
  const controls = html.match(/<div id="garden-actions"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(controls);
  assert.equal([...controls.matchAll(/<button /g)].length, 2);
  assert.doesNotMatch(controls, /control-stone|foundation-stone|<img|control-caption|controls-label|>Controls</);
});


test('Yin–Yang is a labeled night-lighting toggle instead of a portfolio flyout', () => {
  assert.match(html, /<button id="garden-time-toggle" type="button" aria-pressed="false"/);
  assert.match(html, /id="garden-time-toggle"[^>]*>[\s\S]*?<img class="yin-yang"[^>]*alt=""[^>]*aria-hidden="true">[\s\S]*?<span class="navigation-caption">Day \/ Night<\/span>/);
  assert.doesNotMatch(html, /id="garden-menu(?:-toggle)?"/);
});

test('garden time updates on click and after scene loading, independently of motion and page theme', () => {
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  const scene = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
  assert.match(main, /timeButton\.addEventListener\('click'/);
  assert.doesNotMatch(main, /^import .*garden-lighting/m, 'readable portfolio must not depend on loading WebGL modules');
  assert.match(main, /garden\?\.setTimeOfDay\(gardenTime\)/);
  assert.ok(main.indexOf('syncGardenTime();', main.indexOf('garden = await createGarden')) > 0);
  const setter = scene.match(/setTimeOfDay\(value\)\{([^}]+)\}/)?.[1];
  assert.ok(setter);
  assert.match(setter, /lighting\.setTimeOfDay\(value\)/);
  assert.match(setter, /needsRender=true;schedule\(\)/);
  assert.doesNotMatch(setter, /active=|reset\(|camera\./);
  const pageTheme = main.match(/function applyTheme\(theme\) \{([\s\S]*?)\n\}/)?.[1];
  assert.doesNotMatch(pageTheme, /gardenTime|setTimeOfDay/);
  const css = readFileSync(new URL('../dist/three-garden.css', import.meta.url), 'utf8');
  assert.match(css, /data-time-of-day=['"]night['"]/);
  assert.match(css, /prefers-reduced-motion/);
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
  assert.match(scene, /scene-details\.js\?v=9/);
  assert.match(scene, /focus-details\.js\?v=9/);
  assert.match(scene, /detail-diorama\.js\?v=8/);
  assert.match(diorama, /detail-layout\.mjs\?v=7/);
  assert.match(main, /scene\.js\?v=40/);
  assert.doesNotMatch(scene, /wind-leaves\.mjs/);
  assert.match(html, /main\.js\?v=three-55/);
});

test('the garden no longer installs or animates tree wind',()=>{
  const scene=readFileSync(new URL('../dist/scene.js',import.meta.url),'utf8');
  assert.doesNotMatch(scene,/installTreeWind|tree-wind\.mjs|treeWind\?\.setTime/);
  assert.match(scene,/fluid\?\.present\(active,dt\)/,'water motion remains active');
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
test('the header carries interests, CV, contact, language, view and theme; the old side rail and heading row are gone', () => {
  const header = html.match(/<header class="site-header">([\s\S]*?)<\/header>/)[1];
  assert.match(header, /href="https:\/\/senter44\.github\.io\/learning-notes\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.match(header, /href="\.\/assets\/thanasorn-techasen-cv\.pdf" download/);
  assert.match(header, /data-open="contact"/);
  for (const id of ['language-select', 'map-view', 'list-view', 'theme-toggle']) assert.match(header, new RegExp(`id="${id}"`));
  assert.doesNotMatch(html, /class="side-rail"|side-rail\.css|class="garden-heading"/);
  const footer = html.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)[1];
  assert.doesNotMatch(footer, /original garden|chatgpt\.site|learning-notes|cv\.pdf/);
});
test('the garden fills the first screen, carrying its title and the destination bar', () => {
  const layout = html.slice(html.indexOf('class="garden-layout"'), html.indexOf('id="fluid-status"'));
  assert.match(layout, /<div class="garden-title">[\s\S]*?<h1>A garden of <em>possibilities\.<\/em><\/h1><\/div>/);
  assert.match(layout, /<nav id="destinations"/);
  assert.ok(layout.indexOf('<nav id="destinations"') > layout.indexOf('</section>'), 'destinations stay outside the 3D map section');
  assert.match(html, /<link rel="stylesheet" href="\.\/focus-layout\.css\?v=2">/);
  const css = readFileSync(new URL('../dist/focus-layout.css', import.meta.url), 'utf8');
  assert.match(css, /\.garden-map\s*\{\s*height:\s*max\(480px,\s*calc\(100svh/);
  assert.match(css, /\.garden-map\.has-explored \.scene-hint/);
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  assert.match(main, /classList\.add\('has-explored'\)/);
});
test('every reading panel opens with a garden picture', () => {
  for (const place of ['projects','experience','about','toolkit','contact','learning']) {
    const start = html.indexOf(`data-panel="${place}"`);
    const head = html.slice(start, html.indexOf('class="panel-intro"', start));
    assert.match(head, new RegExp(`<div class="${place === 'about' || place === 'contact' ? place : 'panel'}-garden[^"]*" aria-hidden="true"></div>`), `${place} has a picture`);
  }
  assert.match(html, /<link rel="stylesheet" href="\.\/panel-pictures\.css\?v=3">/);
  const css = readFileSync(new URL('../dist/panel-pictures.css', import.meta.url), 'utf8');
  for (const name of ['rocks','path','pavilion','lanterns']) assert.match(css, new RegExp(`\.panel-garden-${name}`));
});
test('panels carry the fuller CV detail: four toolkit groups, five journey steps, longer contribution lists', () => {
  const toolkit = html.slice(html.indexOf('data-panel="toolkit"'), html.indexOf('data-panel="contact"'));
  assert.equal((toolkit.match(/class="toolkit-number"/g) ?? []).length, 4);
  for (const skill of ['GitHub Actions', 'LocalStack', 'CloudFront', 'Secrets Manager', 'Express', 'LaunchDarkly']) assert.match(toolkit, new RegExp(`<span>${skill}</span>`));
  const journey = html.slice(html.indexOf('data-panel="experience"'), html.indexOf('data-panel="about"'));
  assert.equal((journey.match(/<details/g) ?? []).length, 5);
  const platform = html.slice(html.indexOf('data-project-panel="platform"'), html.indexOf('data-project-panel="move"'));
  assert.equal((platform.match(/<li>/g) ?? []).length, 5);
  assert.doesNotMatch(html, /\[X\]/, 'no CV placeholders leak onto the page');
});
test('AI tools have their own tab, naming the second brain, and the toolkit lists them', () => {
  assert.match(html, /<button data-project="ai" aria-pressed="false">AI tools<\/button>/);
  const ai = html.slice(html.indexOf('data-project-panel="ai"'), html.indexOf('data-panel="experience"'));
  assert.match(ai, /<h4>What I have built<\/h4>/);
  assert.match(ai, /Agent Workspace: a local dashboard that connects Claude and Codex through ACP/);
  assert.match(ai, /<li>Second brain: /);
  assert.match(ai, /<span>Second brain<\/span>/);
  const cases = html.slice(html.indexOf('data-project-panel="move"'), html.indexOf('data-project-panel="ai"'));
  assert.doesNotMatch(cases, /What I have built/, 'the AI list lives only in the AI tab');
  const toolkit = html.slice(html.indexOf('data-panel="toolkit"'), html.indexOf('data-panel="contact"'));
  for (const skill of ['Codex', 'ACP', 'Owner agents', 'Second brain', 'Builder / reviewer loops']) assert.match(toolkit, new RegExp(`<span>${skill}</span>`));
});
test('main.js parses as a module (no duplicate top-level declarations)', async () => {
  const {spawnSync} = await import('node:child_process');
  const file = new URL('../dist/main.js', import.meta.url);
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {input: readFileSync(file, 'utf8'), encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
});
test('reset and pause are styled as quiet utilities, below the topic buttons', () => {
  const css = readFileSync(new URL('../dist/focus-layout.css', import.meta.url), 'utf8');
  assert.match(css, /\.scene-controls \.garden-actions button,[^{]*\{[^}]*border:\s*0[^}]*font-size:\s*12px/s);
  assert.match(css, /#garden-motion\[aria-pressed='true'\]::before/);
});
test('the work panel zooms in on the rocks, and about shows the lawn with its shishi-odoshi', () => {
  const css = readFileSync(new URL('../dist/panel-pictures.css', import.meta.url), 'utf8');
  assert.match(css, /\.panel-garden-rocks\s*\{[^}]*background-size:\s*240%/);
  assert.match(css, /\.about-garden\s*\{[^}]*about-shishi\.jpg/);
  const bytes = readFileSync(new URL('../dist/assets/about-shishi.jpg', import.meta.url));
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff', 'a real JPEG');
  assert.ok(bytes.length < 400_000, 'web-sized');
});
test('the work panel tells three decision stories, each with a chosen and a rejected option', () => {
  for (const name of ['move', 'cdk', 'queue']) {
    assert.match(html, new RegExp(`<button data-project="${name}" aria-pressed="false">`));
    const start = html.indexOf(`data-project-panel="${name}"`);
    const panel = html.slice(start, html.indexOf('</article>', start));
    assert.match(panel, /<strong>Chose:<\/strong>/, `${name} names the choice`);
    assert.match(panel, /<strong>Rejected:<\/strong>/, `${name} names the rejected option`);
  }
  for (const name of ['move', 'cdk', 'queue']) assert.match(html, new RegExp(`data-open="projects" data-case="${name}"`), `quick view opens ${name}`);
  const main = readFileSync(new URL('../dist/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(button\.dataset\.case\) selectProject\(button\.dataset\.case\)/);
});
test('the learning panel links every route and labels it as study', () => {
  const start = html.indexOf('data-panel="learning"');
  const panel = html.slice(start, html.indexOf('data-panel="contact"'));
  const links = [...panel.matchAll(/<a (?:class="[^"]*" )?href="(https:\/\/senter44\.github\.io\/learning-notes\/[^"]*)" target="_blank" rel="noopener noreferrer">/g)];
  assert.equal(links.length, 9, 'eight routes plus the "open all" link');
  assert.equal((panel.match(/<small>study<\/small>/g) ?? []).length, 8);
  assert.ok(links.some(([, href]) => href.endsWith('/bitcoin-ecc-explainer.html')), 'links the Bitcoin explainer');
  assert.match(html, /<button class="place lanterns" type="button" data-open="learning"/);
});
