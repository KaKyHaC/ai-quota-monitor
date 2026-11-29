'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('per-group status selections persist and restore independently', async () => {
  const original = Module._load;
  let provider;
  const commands = [];
  const items = [];
  const vscode = {
    EventEmitter: class { event() {} fire() {} dispose() {} },
    ThemeColor: class { constructor(id) { this.id = id; } },
    MarkdownString: class {
      constructor() { this.value = ''; }
      appendMarkdown(value) { this.value += value; return this; }
      appendText(value) { this.value += value.replace(/[\\`*_{}\[\]()#+.!<>$-]/g, '\\$&'); return this; }
    },
    TreeItem: class {},
    TreeItemCollapsibleState: { None: 0, Expanded: 1, Collapsed: 2 },
    StatusBarAlignment: { Left: 1 },
    Uri: { joinPath: (...parts) => parts.join('/') },
    commands: { executeCommand: command => { commands.push(command); } },
    window: {
      registerWebviewViewProvider(id, value) { provider = value; return { dispose() {} }; },
      createTreeView() { return { dispose() {} }; },
      createStatusBarItem(id) {
        const item = { id, show() { this.shown = true; }, dispose() { this.disposed = true; } };
        items.push(item);
        return item;
      },
      showWarningMessage() {}
    }
  };
  let createView;
  try {
    Module._load = function(request, ...args) {
      return request === 'vscode' ? vscode : original.call(this, request, ...args);
    };
    ({ createView } = require('../src/view'));
  } finally {
    Module._load = original;
  }

  const now = Date.now();
  const today = new Date(now);
  const cycleStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12).getTime();
  const group = (id, name) => ({ id, name, weekly: { remaining: 80, resetAt: cycleStart + 7 * 86400000 } });
  const sources = { google: { snapshot: { observedAt: now, groups: [
    group('gemini', 'Gemini Models'), group('shared', 'Claude and GPT models')
  ] } } };
  const stored = {};
  const storage = { get(key, fallback) { return stored[key] ?? fallback; },
    async update(key, value) { stored[key] = value; } };
  const context = { extensionUri: '/extension', globalState: storage, subscriptions: [] };
  let mode = 'calendar';
  let tooltipStyle = 'visual';
  const view = createView(context, () => sources, () => mode, () => tooltipStyle);
  view.render();
  assert.equal(items.filter(item => !item.disposed).length, 1);
  assert.match(items.find(item => !item.disposed).tooltip.value, /data:image\/svg\+xml;base64/);
  tooltipStyle = 'text';
  view.render();
  assert.equal(typeof items.find(item => !item.disposed).tooltip, 'string');
  assert.match(items.find(item => !item.disposed).tooltip, /Gemini Models/);
  tooltipStyle = 'visual';
  view.render();
  assert.match(items.find(item => !item.disposed).tooltip.value, /data:image\/svg\+xml;base64/);

  let receive;
  const webview = { cspSource: 'https://example.test', asWebviewUri: uri => uri,
    onDidReceiveMessage(callback) { receive = callback; } };
  provider.resolveWebviewView({ webview, onDidDispose() {} });
  assert.match(webview.html, /<button type="button" class="freshness[^\"]*" data-action="refresh"/);
  receive({ type: 'refresh' });
  assert.deepEqual(commands, ['aiQuotaMonitor.refresh']);
  assert.match(webview.html, /brands\/gemini\.svg/);
  assert.match(webview.html, /brands\/claude\.svg/);
  assert.match(webview.html, /brands\/openai\.svg/);
  assert.match(webview.html, /--day-count:8/);
  assert.equal((items.find(item => !item.disposed).text.match(/\$\(ai-quota-bar-/g) ?? []).length, 8);
  mode = 'quotaCycle';
  view.render();
  assert.match(webview.html, /--day-count:7/);
  assert.equal((items.find(item => !item.disposed).text.match(/\$\(ai-quota-bar-/g) ?? []).length, 7);
  mode = 'calendar';
  view.render();
  assert.match(webview.html, /--day-count:8/);
  receive({ type: 'setStatusVisibility', provider: 'google', groupId: 'shared', visible: true });
  receive({ type: 'setStatusVisibility', provider: 'google', groupId: 'gemini', visible: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(items.filter(item => !item.disposed).length, 1);
  assert.match(items.find(item => !item.disposed).name, /Claude and GPT/);
  assert.equal(stored['statusVisibility.v1']['["google","shared"]'], true);
  assert.equal(stored['statusVisibility.v1']['["google","gemini"]'], false);

  receive({ type: 'setStatusVisibility', provider: 'google', groupId: 'missing', visible: true });
  receive({ type: 'setStatusVisibility', provider: 'google', groupId: 'gemini', visible: 'yes' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(Object.keys(stored['statusVisibility.v1']).length, 2);
  sources.google.available = false;
  view.render();
  assert.equal(items.filter(item => !item.disposed).length, 0);
  assert.doesNotMatch(webview.html, /Claude and GPT/);
  sources.google.available = true;
  view.render();
  assert.equal(items.filter(item => !item.disposed).length, 1);
  assert.match(items.find(item => !item.disposed).name, /Claude and GPT/);

  for (const subscription of context.subscriptions) subscription.dispose?.();
  const restored = createView({ ...context, subscriptions: [] }, () => sources);
  restored.render();
  assert.equal(items.filter(item => !item.disposed).length, 1);
  assert.match(items.find(item => !item.disposed).name, /Claude and GPT/);
});
