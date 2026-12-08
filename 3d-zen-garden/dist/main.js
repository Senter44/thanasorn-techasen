import {createState, navigate, setView, toggleMotion, shouldAnimate, toggleGardenTime} from './garden-state.mjs?v=2';
import {resolveTheme, toggleTheme, themeButtonLabel} from './theme-state.mjs?v=1';
import {resolveLanguage, translateText, hasThaiTranslation} from './i18n.mjs?v=9';
const $ = selector => document.querySelector(selector);
const languageSelect = $('#language-select');
let language = resolveLanguage(document.documentElement.lang, navigator.language);
const originalTitle = document.title;
const description = $('meta[name="description"]');
const originalDescription = description.content;
const textNodes = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  if (hasThaiTranslation(node.nodeValue)) textNodes.push([node, node.nodeValue]);
}
const attributes = [];
for (const element of document.querySelectorAll('[aria-label], [alt], [title]')) {
  for (const name of ['aria-label', 'alt', 'title']) {
    const original = element.getAttribute(name);
    if (original && hasThaiTranslation(original)) attributes.push([element, name, original]);
  }
}
const localized = source => translateText(source, language);
function applyLanguage(next) {
  language = next;
  document.documentElement.lang = next;
  document.title = localized(originalTitle);
  description.content = localized(originalDescription);
  for (const [node, original] of textNodes) node.nodeValue = localized(original);
  for (const [element, name, original] of attributes) element.setAttribute(name, localized(original));
  languageSelect.value = next;
  applyTheme(document.documentElement.dataset.theme);
  syncMotion();
  syncGardenTime();
  if (dialog.open) {
    $('#detail-title').textContent = localized(places[state.place].title);
    $('#detail-location').textContent = localized(places[state.place].location);
  }
  if (gardenMap.classList.contains('scene-failed')) $('#scene-status').textContent = localized(sceneFailureMessage);
}
const themeButton = $('#theme-toggle');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-label', localized(themeButtonLabel(theme)));
  $('#theme-button-label').textContent = localized(theme === 'dark' ? 'Light' : 'Dark');
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#101a17' : '#eae7dc';
}
applyTheme(resolveTheme(document.documentElement.dataset.theme, matchMedia('(prefers-color-scheme: dark)').matches));
themeButton.addEventListener('click', () => {
  const next = toggleTheme(document.documentElement.dataset.theme);
  applyTheme(next);
  try { localStorage.setItem('garden-theme', next); } catch { /* The switch still works without storage. */ }
});
const dialog = $('#detail-dialog');
const gardenMap = $('#garden-map');
const physicsDialog = $('#physics-dialog');
let garden = null;
let gardenTime = 'day';
const timeButton = $('#garden-time-toggle');
function syncGardenTime() {
  gardenMap.dataset.timeOfDay = gardenTime;
  timeButton.setAttribute('aria-pressed', String(gardenTime === 'night'));
  timeButton.title = localized(gardenTime === 'night' ? 'Switch garden to day' : 'Switch garden to night');
  garden?.setTimeOfDay(gardenTime);
}
timeButton.addEventListener('click', () => {
  gardenTime = toggleGardenTime(gardenTime);
  syncGardenTime();
});
const motionButton = $('#garden-motion');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let state = createState(reducedMotion.matches);
let opener = null;
const sceneFailureMessage = 'The 3D garden could not load on this device. You can still explore everything using Quick view or the navigation below.';
const places = {
  projects: {title:'Selected work.', location:'01 / THE ROCK ISLANDS'},
  experience: {title:'The path so far.', location:'02 / THE STEPPING STONES'},
  about: {title:'A curious mind.', location:'03 / THE SHISHI-ODOSHI'},
  toolkit: {title:'My toolkit.', location:'04 / THE PAVILION'},
  contact: {title:'Let’s connect.', location:'05 / BY THE POND'},
  learning: {title:'Lighting up how things work.', location:'06 / THE LANTERNS'},
};
applyLanguage(language);
languageSelect.addEventListener('change', () => {
  applyLanguage(languageSelect.value);
  try { localStorage.setItem('garden-language', language); } catch { /* Switching still works without storage. */ }
});
function syncMotion() {
  const bounds = gardenMap.getBoundingClientRect();
  const visible = !document.hidden && bounds.bottom > 0 && bounds.top < innerHeight;
  const animate = shouldAnimate(state, visible) && !physicsDialog.open;
  garden?.setActive(animate);
  motionButton.setAttribute('aria-pressed', String(state.paused));
  $('#garden-motion-label').textContent = localized(state.paused ? 'Play motion' : 'Pause motion');
}
function openPlace(place, trigger) {
  if (!places[place]) return;
  state = navigate(state, place);
  opener = trigger;
  garden?.focus(place, !state.paused && !reducedMotion.matches);
  $('#detail-title').textContent = localized(places[place].title);
  $('#detail-location').textContent = localized(places[place].location);
  $('#panel-number').textContent = `${Object.keys(places).indexOf(place) + 1} / ${Object.keys(places).length}`;
  document.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== place; });
  dialog.showModal();
  document.body.classList.add('reading');
  $('#panel-scroll').scrollTop = 0;
  $('#detail-title').focus({preventScroll:true});
  syncMotion();
}
function selectProject(name) {
  const target = document.querySelector(`[data-project="${name}"]`);
  if (!target) return;
  document.querySelectorAll('[data-project]').forEach(item => item.setAttribute('aria-pressed', String(item === target)));
  document.querySelectorAll('[data-project-panel]').forEach(panel => { panel.hidden = panel.dataset.projectPanel !== name; });
}
document.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.case) selectProject(button.dataset.case);
  openPlace(button.dataset.open, button);
}));
$('#close-detail').addEventListener('click', () => dialog.close());
$('#return-garden').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
});
dialog.addEventListener('close', () => {
  state = navigate(state, null);
  document.body.classList.remove('reading');
  opener?.focus({preventScroll:true});
  syncMotion();
});
for (const [id, view] of [['map-view','map'], ['list-view','list']]) {
  $(`#${id}`).addEventListener('click', () => {
    state = setView(state, view);
    $('#garden-layout').hidden = view !== 'map';
    $('#quick-view').hidden = view !== 'list';
    $('#map-view').setAttribute('aria-pressed', String(view === 'map'));
    $('#list-view').setAttribute('aria-pressed', String(view === 'list'));
    syncMotion();
  });
}
// Once someone drags, scrolls or uses the keys on the garden, the drag hint has done its job.
for (const type of ['pointerdown', 'wheel', 'keydown']) {
  $('#garden-canvas').addEventListener(type, () => gardenMap.classList.add('has-explored'), {once: true, passive: true});
}
document.querySelectorAll('[data-project]').forEach(button => button.addEventListener('click', () => selectProject(button.dataset.project)));
motionButton.addEventListener('click', () => {state = toggleMotion(state); syncMotion();});
reducedMotion.addEventListener('change', () => {state = {...state, paused:reducedMotion.matches}; syncMotion();});
new IntersectionObserver(syncMotion).observe(gardenMap);
window.addEventListener('scroll', syncMotion, {passive:true});
window.addEventListener('resize', syncMotion, {passive:true});
document.addEventListener('visibilitychange', syncMotion);
$('#reset-view').addEventListener('click', () => garden?.reset());
$('#open-physics').addEventListener('click', () => {
  $('#physics-frame').src = './bamboo-3d/';
  physicsDialog.showModal();
  syncMotion();
});
$('#close-physics').addEventListener('click', () => physicsDialog.close());
physicsDialog.addEventListener('close', () => {
  $('#physics-frame').src = 'about:blank';
  $('#open-physics').focus();
  syncMotion();
});
function showSceneError(error) {
  garden?.dispose();
  garden = null;
  gardenMap.classList.remove('scene-loading');
  gardenMap.classList.add('scene-failed');
  timeButton.disabled = true;
  $('#scene-status').hidden = false;
  $('#scene-status').textContent = localized(sceneFailureMessage);
  console.error('Garden rendering failed:', error);
}
gardenMap.classList.add('scene-loading');
import('./scene.js?v=40').then(async ({createGarden}) => {
  garden = await createGarden({canvas:$('#garden-canvas'),container:gardenMap,onSelect:place=>openPlace(place,document.querySelector(`.place[data-open="${place}"]`)),onError:showSceneError});
  gardenMap.classList.remove('scene-loading');
  gardenMap.classList.add('scene-ready');
  syncGardenTime();
  $('#scene-status').hidden = true;
  syncMotion();
}).catch(showSceneError);
window.addEventListener('pagehide', event => {
  if (event.persisted) garden?.setActive(false);
  else garden?.dispose();
});
window.addEventListener('pageshow', syncMotion);
syncMotion();
