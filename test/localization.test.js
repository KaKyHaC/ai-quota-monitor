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
    if (!html.includes('Weekly remaining') || !html.includes('Show in status bar') || !html.includes('<span>Неделя</span>') || html.includes('Осталось на неделю')) throw new Error(html);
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
    if (!decoded.includes('Day 7 of 7') || !decoded.includes('ago')) throw new Error('Missing translated day or freshness');
  `;
  execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
});

test('translation catalog covers complete messages with matching placeholders', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const catalog = require('../src/locales/en.json');
  const locales = fs.readdirSync(path.join(__dirname, '..', 'src', 'locales')).filter(file => file.endsWith('.json'));
  const src = path.join(__dirname, '..', 'src');
  for (const file of ['extension.js', 'providers.js', 'presentation.js', 'view.js', 'chart.js']) {
    const contents = fs.readFileSync(path.join(src, file), 'utf8');
    for (const [, message] of contents.matchAll(/\bt\('([^']+)'/g)) {
      assert.ok(Object.hasOwn(catalog, message), `Missing translation in ${file}: ${message}`);
    }
  }
  for (const file of locales) {
    const messages = require(path.join(__dirname, '..', 'src', 'locales', file));
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(catalog).sort(), file);
    for (const [key, translated] of Object.entries(catalog)) {
      const message = messages[key];
      const placeholders = text => [...text.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
      assert.deepEqual(placeholders(translated), placeholders(message), `${file}: ${key}`);
    }
  }
});

test('every selectable language has matching runtime and manifest translations', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const packageJson = require('../package.json');
  const setting = packageJson.contributes.configuration.properties['aiQuotaMonitor.language'];
  const base = require('../package.nls.json');
  const checkReferences = value => {
    if (typeof value === 'string') {
      const key = /^%([^%]+)%$/.exec(value)?.[1];
      if (key) assert.ok(Object.hasOwn(base, key), `Missing manifest translation: ${key}`);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(checkReferences);
    }
  };
  checkReferences(packageJson.contributes);
  assert.equal(setting.enum.length, setting.enumItemLabels.length);
  assert.deepEqual([...setting.enum].sort(), ['auto', 'en', 'ru', 'cs', 'de', 'es', 'fr', 'hu', 'it', 'ja', 'ko', 'pl', 'pt-br', 'tr', 'zh-cn', 'zh-tw'].sort());
  for (const language of setting.enum.filter(value => value !== 'auto')) {
    assert.ok(fs.existsSync(path.join(root, 'src', 'locales', `${language}.json`)), language);
    if (language !== 'en') {
      const manifest = require(path.join(root, `package.nls.${language}.json`));
      assert.deepEqual(Object.keys(manifest).sort(), Object.keys(base).sort(), language);
      for (const [key, value] of Object.entries(manifest)) assert.ok(typeof value === 'string' && value.trim(), `${language}: ${key}`);
    }
    const program = `
      const assert = require('node:assert/strict');
      const Module = require('node:module');
      const load = Module._load;
      let selected = 'auto';
      const vscode = { env: { language: ${JSON.stringify(language)} }, workspace: { getConfiguration: () => ({ get: () => selected }) } };
      Module._load = function(id, ...args) { return id === 'vscode' ? vscode : load.call(this, id, ...args); };
      const { locale, t } = require('./src/i18n');
      assert.equal(locale, ${JSON.stringify(language)});
      const { chartHtml } = require('./src/chart');
      const { dailyBudget } = require('./src/quota');
      const now = Date.now();
      const weekly = { remaining: 80, resetAt: now + 7 * 86400000 };
      const group = { id: 'x', name: 'Codex', freshness: 'live', observedAt: now, weekly, dayBoundary: 'calendar', budget: dailyBudget(weekly, now, 'calendar') };
      const html = chartHtml([['codex', group, true]], { stylesheet: 'style', cspSource: 'test', now });
      assert.ok(html.includes(t('quota.weeklyRemaining')), ${JSON.stringify(language)});
      const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(now);
      const compact = [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(weekday)].slice(0, 2).map(part => part.segment).join('');
      assert.ok(html.includes(compact), ${JSON.stringify(language)});
      assert.ok(html.includes(t('budget.dailyCompact')), ${JSON.stringify(language)});
      selected = ${JSON.stringify(language)};
      vscode.env.language = 'xx';
      delete require.cache[require.resolve('./src/i18n')];
      assert.equal(require('./src/i18n').locale, selected);
    `;
    execFileSync(process.execPath, ['-e', program], { cwd: root });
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
    ['ru-RU', 'ru', 'Неделя'], ['en-US', 'en', 'Week'], ['fr-FR', 'fr', 'Semaine'], ['de-DE', 'de', 'Woche'],
    ['pt-BR', 'pt-br', 'Semana'], ['pt-PT', 'en', 'Week'],
    ['zh-CN', 'zh-cn', '每周'], ['zh-Hans-CN', 'zh-cn', '每周'], ['zh-TW', 'zh-tw', '每週'], ['zh-Hant-HK', 'zh-tw', '每週'],
    ['xx-XX', 'en', 'Week']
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
