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
  const renderedModes = [];
  let onConfig;
  let codexCalls = 0;
  let codexFailure;
  const validations = [];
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
      showInputBox: async (options) => { if (options.validateInput) validations.push(options.validateInput); return inputs.shift(); },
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
        async codex() { codexCalls++; if (codexFailure) throw codexFailure; return [{ id: 'codex', name: 'Codex', weekly: { remaining: 50, resetAt: null } }]; },
        async google() { throw new MissingExecutable('not found'); }
      }) };
      if (request === './view') return { createView(_context, read, readMode) { readSources = read; return { render() { renderedModes.push(readMode()); } }; },
        PROVIDERS: { codex: 'Codex', google: 'Antigravity' }, PACE: {} };
      return originalLoad.call(this, request, ...args);
    };
    const { activate } = require('../src/extension');
    activate(context);
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.available, true);
    assert.equal(readSources().google.available, false);
    assert.equal(readSources().codex.snapshot.groups[0].name, 'Codex');
    assert.equal(renderedModes.at(-1), 'calendar');
    values.dayBoundary = 'quotaCycle';
    onConfig({ affectsConfiguration: name => name === 'aiQuotaMonitor' || name === 'aiQuotaMonitor.dayBoundary' });
    assert.equal(renderedModes.at(-1), 'quotaCycle');
    values.dayBoundary = 'calendar';
    onConfig({ affectsConfiguration: name => name === 'aiQuotaMonitor' || name === 'aiQuotaMonitor.dayBoundary' });
    assert.equal(renderedModes.at(-1), 'calendar');
    await new Promise(resolve => setImmediate(resolve));

    const firstSnapshot = readSources().codex.snapshot;
    codexFailure = new QuotaError('Please sign in');
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.error, 'Please sign in');
    assert.equal(readSources().codex.snapshot, firstSnapshot);
    assert.equal(require('../src/quota').visibleGroups(readSources().codex, Date.now())[0].freshness, 'stale');
    codexFailure = undefined;
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.error, undefined);
    assert.equal(require('../src/quota').visibleGroups(readSources().codex, Date.now())[0].freshness, 'live');

    values.googleMode = 'on';
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().google.available, true);
    assert.equal(readSources().google.error, 'not found');
    values.googleMode = 'auto';

    picks.push({ label: 'Add group', id: null });
    inputs.push('Неделя {1}', '75', '', '');
    await commands.get('aiQuotaMonitor.manual')();
    assert.equal(readSources().google.available, true);
    assert.equal(readSources().google.manual[0].name, 'Неделя {1}');
    assert.equal(readSources().google.manual[0].weekly.remaining, 75);
    assert.ok(validations[1]('-1'));
    assert.ok(validations[1]('101'));
    assert.equal(validations[1]('75,5'), undefined);
    assert.ok(validations[2]('2020-02-30 12:00'));
    assert.equal(validations[2](''), undefined);

    picks.push({ label: 'Неделя {1}', id: 'manual:неделя {1}' }, 'Update manual data');
    inputs.push(undefined);
    await commands.get('aiQuotaMonitor.manual')();
    assert.equal(readSources().google.manual[0].weekly.remaining, 75);
    picks.push({ label: 'Неделя {1}', id: 'manual:неделя {1}' }, 'Update manual data');
    inputs.push('50', '', '');
    await commands.get('aiQuotaMonitor.manual')();
    assert.equal(readSources().google.manual[0].weekly.remaining, 50);
    picks.push({ label: 'Неделя {1}', id: 'manual:неделя {1}' }, 'Delete manual data');
    await commands.get('aiQuotaMonitor.manual')();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(readSources().google.manual.length, 0);
    assert.equal(readSources().google.available, false);
    picks.push({ label: 'Add group', id: null });
    inputs.push('Неделя {1}', '75', '', '');
    await commands.get('aiQuotaMonitor.manual')();

    const callsBeforeDisable = codexCalls;
    values.codexMode = 'off';
    onConfig({ affectsConfiguration: () => true });
    await new Promise(resolve => setImmediate(resolve));
    await commands.get('aiQuotaMonitor.refresh')();
    assert.equal(readSources().codex.available, false);
    assert.equal(codexCalls, callsBeforeDisable);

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
