'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('provider detection, settings and manual quotas work together', async () => {
  const originalLoad = Module._load;
  const commands = new Map();
  const values = { codexMode: 'auto', googleMode: 'auto', notifications: false };
  const saved = {};
  const inputs = [];
  const picks = [];
  let readSources;
  let onConfig;
  let codexCalls = 0;
  class QuotaError extends Error {}
  class MissingExecutable extends QuotaError {}
  const vscode = {
    env: { language: 'en' },
    workspace: {
      getConfiguration: () => ({ get(key, fallback) { return values[key] ?? fallback; } }),
      onDidChangeConfiguration(callback) { onConfig = callback; return { dispose() {} }; }
    },
    window: {
      state: { focused: false },
      onDidChangeWindowState() { return { dispose() {} }; },
      withProgress: (_options, callback) => callback(),
      showQuickPick: async () => picks.shift(),
      showInputBox: async () => inputs.shift(),
      showInformationMessage() {}, showWarningMessage() {}
    },
    commands: { registerCommand(id, callback) { commands.set(id, callback); return { dispose() {} }; } }
  };
  const context = {
    extensionPath: '/test', subscriptions: [],
    globalState: { get(key, fallback) { return saved[key] ?? fallback; }, async update(key, value) { saved[key] = value; } }
  };
  try {
    Module._load = function(request, ...args) {
      if (request === 'vscode') return vscode;
      if (request === './providers') return { QuotaError, MissingExecutable, createProviders: () => ({
        async codex() { codexCalls++; return [{ id: 'codex', name: 'Codex', weekly: { remaining: 50, resetAt: null } }]; },
        async google() { throw new MissingExecutable('not found'); }
      }) };
      if (request === './view') return { createView(_context, read) { readSources = read; return { render() {} }; },
        PROVIDERS: { codex: 'Codex', google: 'Antigravity' }, PACE: {} };
      return originalLoad.call(this, request, ...args);
    };
    const { activate } = require('../src/extension');
    activate(context);
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.available, true);
    assert.equal(readSources().google.available, false);
    assert.equal(readSources().codex.snapshot.groups[0].name, 'Codex');

    picks.push({ label: 'Add group', id: null });
    inputs.push('Неделя {1}', '75', '', '');
    await commands.get('aiQuotaMonitor.manual')();
    assert.equal(readSources().google.available, true);
    assert.equal(readSources().google.manual[0].name, 'Неделя {1}');
    assert.equal(readSources().google.manual[0].weekly.remaining, 75);

    values.codexMode = 'off';
    onConfig({ affectsConfiguration: () => true });
    await new Promise(resolve => setImmediate(resolve));
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.available, false);
    assert.equal(codexCalls, 1);

    values.googleMode = 'off';
    onConfig({ affectsConfiguration: () => true });
    await new Promise(resolve => setImmediate(resolve));
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().google.available, false);
    assert.equal(readSources().google.manual[0].name, 'Неделя {1}');
  } finally {
    Module._load = originalLoad;
    for (const item of context.subscriptions) item.dispose?.();
  }
});
