'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('disabling a provider during refresh never displays its late result', async () => {
  const originalLoad = Module._load;
  const commands = new Map();
  const settings = { codexMode: 'auto', googleMode: 'off', notifications: false };
  const states = [];
  let callback;
  let resolveCodex;
  const pending = new Promise(resolve => { resolveCodex = resolve; });
  class QuotaError extends Error {}
  class MissingExecutable extends QuotaError {}
  const vscode = {
    env: { language: 'en' },
    workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }),
      onDidChangeConfiguration(fn) { callback = fn; return { dispose() {} }; } },
    window: { state: { focused: false }, onDidChangeWindowState: () => ({ dispose() {} }),
      withProgress: (_, fn) => fn(), showInformationMessage() {} },
    commands: { registerCommand(id, fn) { commands.set(id, fn); return { dispose() {} }; } }
  };
  const context = { extensionPath: '/test', subscriptions: [], globalState: { get: (_, fallback) => fallback, update: async () => {} } };
  try {
    Module._load = function(request, ...args) {
      if (request === 'vscode') return vscode;
      if (request === './providers') return { QuotaError, MissingExecutable, createProviders: () => ({ codex: () => pending, google: async () => [] }) };
      if (request === './view') return { createView(_context, sources) { return { render() { states.push(sources().codex.available); } }; }, PROVIDERS: {}, PACE: {} };
      return originalLoad.call(this, request, ...args);
    };
    require('../src/extension').activate(context);
    const refresh = commands.get('aiQuotaMonitor.refresh')();
    settings.codexMode = 'off';
    callback({ affectsConfiguration: name => name === 'aiQuotaMonitor' });
    resolveCodex([{ id: 'codex', name: 'Codex', weekly: { remaining: 50, resetAt: null } }]);
    await refresh;
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!states.includes(true), `Disabled provider was shown: ${states}`);
    assert.equal(states.at(-1), false);
  } finally {
    Module._load = originalLoad;
    for (const item of context.subscriptions) item.dispose?.();
  }
});
