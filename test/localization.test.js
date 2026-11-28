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
    if (!html.includes('Weekly remaining') || !html.includes('In status bar') || !html.includes('&#1053;&#1077;&#1076;&#1077;&#1083;&#1103;') || html.includes('Осталось на неделю')) throw new Error(html);
  `;
  execFileSync(process.execPath, ['-e', program], { cwd: require('node:path').join(__dirname, '..') });
});

test('missing CLI differs from an invalid explicit path', () => {
  const { findExecutable, MissingExecutable, QuotaError } = require('../src/providers');
  assert.throws(() => findExecutable('', [], 'ai-quotas-test-nonexistent'), MissingExecutable);
  assert.throws(() => findExecutable('/ai-quotas-test-nonexistent', [], 'codex'), (error) => error instanceof QuotaError && !(error instanceof MissingExecutable));
});
