'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

test('English IDE language translates the chart and preserves group names', () => {
  const program = `
    const Module = require('node:module');
    const load = Module._load;
    Module._load = function(id, ...args) { return id === 'vscode' ? { env: { language: 'en' } } : load.call(this, id, ...args); };
    const { chartHtml } = require('./src/chart');
    const html = chartHtml([['codex', { id: 'x', name: 'Неделя', freshness: 'live', observedAt: Date.now(), weekly: { remaining: 80 } }, true]], { stylesheet: 'style', cspSource: 'test' });
    if (!html.includes('Weekly remaining') || !html.includes('In status bar') || !html.includes('<span>Неделя</span>') || html.includes('Осталось на неделю')) throw new Error(html);
  `;
  execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
});

test('missing CLI differs from an invalid explicit path', () => {
  const { findExecutable, MissingExecutable, QuotaError } = require('../src/providers');
  assert.throws(() => findExecutable('', [], 'ai-quotas-test-nonexistent'), MissingExecutable);
  assert.throws(() => findExecutable('/ai-quotas-test-nonexistent', [], 'codex'), (error) => error instanceof QuotaError && !(error instanceof MissingExecutable));
});


test('English chart translates dynamic day and freshness text', () => {
  const program = `
    const Module = require('node:module');
    const load = Module._load;
    Module._load = function(id, ...args) { return id === 'vscode' ? { env: { language: 'en' } } : load.call(this, id, ...args); };
    const { chartHtml } = require('./src/chart');
    const now = Date.now();
    const html = chartHtml([['codex', { id: 'x', name: 'Codex', freshness: 'live', observedAt: now - 60000, weekly: { remaining: 80, resetAt: now + 86400000 }, budget: { available: 10, day: 7, endsAt: now + 3600000 } }, true]], { stylesheet: 'style', cspSource: 'test', now });
    const decoded = html.replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
    if (/День|назад|доступно|нет данных/i.test(decoded)) throw new Error('Untranslated chart text: ' + decoded);
    if (!decoded.includes('Day 7/7') || !decoded.includes('ago')) throw new Error('Missing translated day or freshness');
  `;
  execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
});

test('translation catalog covers complete messages with matching placeholders', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const catalog = require('../src/locales/en.json');
  const russian = require('../src/locales/ru.json');
  assert.deepEqual(Object.keys(russian).sort(), Object.keys(catalog).sort());
  const src = path.join(__dirname, '..', 'src');
  for (const file of ['extension.js', 'providers.js', 'presentation.js', 'view.js', 'chart.js']) {
    const contents = fs.readFileSync(path.join(src, file), 'utf8');
    for (const [, message] of contents.matchAll(/\bt\('([^']+)'/g)) {
      assert.ok(Object.hasOwn(catalog, message), `Missing translation in ${file}: ${message}`);
    }
  }
  for (const [key, translated] of Object.entries(catalog)) {
    const message = russian[key];
    const placeholders = text => [...text.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
    assert.deepEqual(placeholders(translated), placeholders(message), key);
  }
});

test('translation interpolates without translating or interpreting inserted values', () => {
  const program = `
    const assert = require('node:assert/strict');
    const Module = require('node:module');
    const load = Module._load;
    Module._load = function(id, ...args) { return id === 'vscode' ? { env: { language: 'en' } } : load.call(this, id, ...args); };
    const { t } = require('./src/i18n');
    assert.equal(t('status.showGroup', 'Неделя {1}'), 'Show Неделя {1} in status bar');
    assert.equal(t('missing.key'), 'missing.key');
    const { findExecutable } = require('./src/providers');
    assert.throws(() => findExecutable('/nonexistent', [], 'Неделя'), error => error.message === 'Check the absolute path to Неделя in AI Quotas settings.');
  `;
  execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
});

test('regional locales select their catalog and unsupported languages fall back to English', () => {
  for (const [language, expectedLocale, expectedText] of [
    ['ru-RU', 'ru', 'Неделя'], ['en-US', 'en', 'Week'], ['fr-FR', 'en', 'Week']
  ]) {
    const program = `
      const assert = require('node:assert/strict');
      const Module = require('node:module');
      const load = Module._load;
      Module._load = function(id, ...args) { return id === 'vscode' ? { env: { language: ${JSON.stringify(language)} } } : load.call(this, id, ...args); };
      const { t, locale } = require('./src/i18n');
      assert.equal(locale, ${JSON.stringify(expectedLocale)});
      assert.equal(t('quota.week'), ${JSON.stringify(expectedText)});
    `;
    execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
  }
});

test('explicit language overrides the IDE language in text and formatting', () => {
  for (const [ide, selected, expected, text, formatted] of [
    ['en-US', 'ru', 'ru', 'Неделя', '1,5'],
    ['ru-RU', 'en', 'en', 'Week', '1.5'],
    ['ru-RU', 'auto', 'ru', 'Неделя', '1,5']
  ]) {
    const program = `
      const assert = require('node:assert/strict');
      const Module = require('node:module');
      const load = Module._load;
      const vscode = { env: { language: ${JSON.stringify(ide)} }, workspace: { getConfiguration: () => ({ get: () => ${JSON.stringify(selected)} }) } };
      Module._load = function(id, ...args) { return id === 'vscode' ? vscode : load.call(this, id, ...args); };
      const { t, locale } = require('./src/i18n');
      const { percent } = require('./src/presentation');
      assert.equal(locale, ${JSON.stringify(expected)});
      assert.equal(t('quota.week'), ${JSON.stringify(text)});
      assert.equal(percent(1.5), ${JSON.stringify(formatted)} + '%');
    `;
    execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
  }
});
