import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLanguage, toggleLanguage, translateText, hasThaiTranslation} from '../dist/i18n.mjs';

test('saved language wins, with Thai browser language as fallback', () => {
  assert.equal(resolveLanguage('en', 'th-TH'), 'en');
  assert.equal(resolveLanguage('th', 'en-US'), 'th');
  assert.equal(resolveLanguage(null, 'th-TH'), 'th');
  assert.equal(resolveLanguage('invalid', 'en-US'), 'en');
  assert.equal(resolveLanguage(null, undefined), 'en');
});

test('Thai and English switches are reversible', () => {
  assert.equal(toggleLanguage('en'), 'th');
  assert.equal(toggleLanguage('th'), 'en');
});

test('Thai copy covers the page, destinations, and detail text', () => {
  for (const source of [
    'Day / Night', 'Switch garden to night', 'Switch garden to day',
    'A garden of', 'Selected work', 'My journey', 'A little about me',
    'Skills & CV', 'Let’s connect', 'GARDEN PATHS', 'VIEW & MOTION', 'Controls', 'The systems behind the experience.',
    'I build TypeScript APIs, shared infrastructure, and internal tools for a global CMS and enrollment platform.',
    'From physical networks to digital systems.', 'The tools I reach for, and the foundations behind them.',
    'Have a role, a project, or an interesting systems problem?',
    'Close details and return to garden', 'The 3D garden could not load on this device. You can still explore everything using Quick view or the navigation below.',
  ]) {
    assert.match(translateText(source, 'th'), /[ก-๙]/u, source);
    assert.equal(translateText(source, 'en'), source);
  }
  assert.equal(translateText('  Selected work  ', 'th').trim(), translateText('Selected work', 'th'));
  assert.equal(hasThaiTranslation('Selected work'), true);
  assert.equal(hasThaiTranslation('TypeScript'), false);
  assert.equal(translateText('TypeScript', 'th'), 'TypeScript');
});

test('the fuller panel text has Thai copy too', () => {
  for (const source of [
    'A shared AWS CDK Lambda stack construct that all 24 services reuse.',
    'Payment provider integrations, built together with the payment team.',
    'RF internship', 'Ship', 'Pipelines, local stacks and release checks.',
    'Senior project: a smartphone ECG and heart-rate analysis system.',
    'Today I own TypeScript microservices end to end: API design, AWS CDK infrastructure and multi-stage CI/CD, for e-commerce checkout, payment integrations and a global CMS.',
    'Bitcoin security', 'One page, from elliptic curves to signatures and the quantum question (in Thai).',
  ]) assert.match(translateText(source, 'th'), /[ก-๙]/u, source);
});

test('the AI experience text has Thai copy too', () => {
  for (const source of ['What I have built', 'AI-assisted engineering', 'Owner agents', 'Second brain', 'AI tools', 'Agents that work as a team.',
    'A shared brainstorm space where Claude Code and Codex trade ideas in rounds, with every answer labelled by model.']) {
    assert.match(translateText(source, 'th'), /[ก-๙]/u, source);
  }
});
