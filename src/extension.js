'use strict';

const vscode = require('vscode');
const { t } = require('./i18n');
const { quotaWindow, visibleGroups, notification, DAY } = require('./quota');
const { percent } = require('./presentation');
const { createProviders, QuotaError, MissingExecutable } = require('./providers');
const { createView, PROVIDERS } = require('./view');

const POLL_INTERVAL = 5 * 60 * 1000;
const STORAGE = { codex: 'codex.snapshot.v1', google: 'google.snapshot.v1', manual: 'google.manual.v1', alerts: 'notifications.v2' };

function parsePercent(value) {
  return /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(',', '.')) : NaN;
}

function parseLocalReset(value) {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
  if (!match) return NaN;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day &&
    date.getHours() === hour && date.getMinutes() === minute ? date.getTime() : NaN;
}

async function enterWindow(title) {
  const percent = await vscode.window.showInputBox({
    title, prompt: t('manual.percentPrompt'), ignoreFocusOut: true,
    validateInput: (value) => value.trim() && !(parsePercent(value) >= 0 && parsePercent(value) <= 100) ?
      t('manual.percentValidation') : undefined
  });
  if (percent === undefined) return null;
  if (!percent.trim()) return undefined;
  const reset = await vscode.window.showInputBox({
    title, prompt: t('manual.resetPrompt'),
    ignoreFocusOut: true,
    validateInput: (value) => value.trim() && !(parseLocalReset(value) > Date.now()) ?
      t('manual.resetValidation') : undefined
  });
  if (reset === undefined) return null;
  return quotaWindow(parsePercent(percent), parseLocalReset(reset));
}

async function editManualQuotas(source) {
  const groups = new Map([...(source.snapshot?.groups ?? []), ...(source.manual ?? [])].map((group) => [group.id, group]));
  const selection = await vscode.window.showQuickPick([
    ...Array.from(groups.values(), (group) => ({ label: group.name, id: group.id })),
    { label: t('manual.addGroup'), id: null }
  ], { title: t('manual.title'), placeHolder: t('manual.selectGroup') });
  if (!selection) return;

  let { id, label: name } = selection;
  if (id === null) {
    name = (await vscode.window.showInputBox({ prompt: t('manual.groupName'),
      validateInput: (value) => value.trim().length > 60 ? t('manual.nameValidation') : undefined }))?.trim();
    if (!name) return;
    id = Array.from(groups.values()).find((group) => group.name.toLowerCase() === name.toLowerCase())?.id ?? `manual:${name.toLowerCase()}`;
  }
  const current = source.manual?.find((group) => group.id === id);
  if (current) {
    const action = await vscode.window.showQuickPick([t('manual.update'), t('manual.delete')], { title: name });
    if (!action) return;
    if (action === t('manual.delete')) return { id };
  }

  const weekly = await enterWindow(`${name} · ${t('quota.week')}`);
  if (weekly === null) return;
  const fiveHour = await enterWindow(`${name} · ${t('quota.fiveHours')}`);
  if (fiveHour === null) return;
  if (!weekly && !fiveHour) {
    void vscode.window.showInformationMessage(t('manual.enterAtLeastOne'));
    return;
  }
  return { id, group: { id, name, weekly, fiveHour, observedAt: Date.now() } };
}

function activate(context) {
  const storage = context.globalState;
  const sources = {
    codex: { snapshot: storage.get(STORAGE.codex) },
    google: { snapshot: storage.get(STORAGE.google), manual: storage.get(STORAGE.manual, []) }
  };
  for (const [provider, source] of Object.entries(sources)) {
    if (vscode.workspace.getConfiguration('aiQuotaMonitor').get(`${provider}Mode`, 'auto') === 'off') source.available = false;
    if (source.snapshot) source.error = t('source.savedWaiting');
  }
  const providers = createProviders(vscode, context.extensionPath);
  const readMode = () => vscode.workspace.getConfiguration('aiQuotaMonitor').get('dayBoundary', 'calendar');
  const readTooltipStyle = () => vscode.workspace.getConfiguration('aiQuotaMonitor').get('tooltipStyle', 'visual');
  const view = createView(context, () => sources, readMode, readTooltipStyle);
  let lastPoll = -Infinity;
  let inFlight;
  let repoll = false;
  let disposed = false;
  let sendingAlerts = false;

  async function notify() {
    if (sendingAlerts || disposed || !vscode.window.state.focused ||
        !vscode.workspace.getConfiguration('aiQuotaMonitor').get('notifications')) return;
    sendingAlerts = true;
    try {
      const now = Date.now();
      const shown = Object.fromEntries(Object.entries(storage.get(STORAGE.alerts, {}))
        .filter(([, time]) => now - time < 14 * DAY));
      const messages = [];
      for (const [provider, source] of Object.entries(sources)) {
        if (source.available === false) continue;
        for (const group of visibleGroups(source, now, readMode())) {
          const alert = notification(provider, group);
          if (!alert || shown[alert.key]) continue;
          shown[alert.key] = now;
          const label = group.name === PROVIDERS[provider] ? group.name : `${PROVIDERS[provider]} · ${group.name}`;
          const detail = alert.type === 'extra' ? t('notification.extra', percent(alert.amount)) :
            alert.amount >= 0.05 ? t('notification.overspent', percent(alert.amount)) : t('notification.exhausted');
          messages.push([alert.type, `AI Quotas · ${label} · ${detail}`]);
        }
      }
      if (!messages.length) return;
      await storage.update(STORAGE.alerts, shown);
      if (disposed) return;
      for (const [type, message] of messages) {
        if (type === 'exhausted') void vscode.window.showWarningMessage(message);
        else void vscode.window.showInformationMessage(message);
      }
    } catch {
      console.warn('AI Quotas: could not save notification state.');
    } finally {
      sendingAlerts = false;
    }
  }

  async function updateSource(provider) {
    const source = sources[provider];
    const mode = vscode.workspace.getConfiguration('aiQuotaMonitor').get(`${provider}Mode`, 'auto');
    if (mode === 'off') { source.available = false; return; }
    let groups;
    try {
      groups = await providers[provider]();
    } catch (error) {
      if (disposed) return;
      const currentMode = vscode.workspace.getConfiguration('aiQuotaMonitor').get(`${provider}Mode`, 'auto');
      if (currentMode === 'off') { source.available = false; return; }
      source.available = currentMode === 'on' || !(error instanceof MissingExecutable) || Boolean(source.manual?.length);
      source.error = error instanceof QuotaError ? error.message : t('error.refresh');
      return;
    }
    if (disposed) return;
    if (vscode.workspace.getConfiguration('aiQuotaMonitor').get(`${provider}Mode`, 'auto') === 'off') {
      source.available = false;
      return;
    }
    source.available = true;
    source.snapshot = { groups, observedAt: Date.now() };
    source.error = undefined;
    try {
      await storage.update(STORAGE[provider], source.snapshot);
    } catch {
      console.warn('AI Quotas: could not save the local quota snapshot.');
    }
  }

  async function poll() {
    if (disposed) return;
    if (inFlight) { repoll = true; return inFlight; }
    lastPoll = Date.now();
    inFlight = Promise.all(Object.keys(sources).map(updateSource));
    try {
      await inFlight;
      if (!disposed) {
        view.render();
        void notify();
      }
    } finally {
      inFlight = undefined;
      if (repoll && !disposed) { repoll = false; void poll(); }
    }
  }

  function tick() {
    if (!vscode.window.state.focused) return;
    view.render();
    if (Date.now() - lastPoll >= POLL_INTERVAL) void poll();
    else void notify();
  }

  const heartbeat = setInterval(tick, 30000);
  context.subscriptions.push(
    { dispose() { disposed = true; clearInterval(heartbeat); } },
    vscode.window.onDidChangeWindowState(tick),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('aiQuotaMonitor.language')) {
        const reload = t('settings.reloadNow');
        void (async () => {
          const choice = await vscode.window.showInformationMessage(t('settings.languageReload'), reload);
          if (choice === reload) await vscode.commands.executeCommand('workbench.action.reloadWindow');
        })();
      }
      if (event.affectsConfiguration('aiQuotaMonitor')) {
        for (const [provider, source] of Object.entries(sources)) {
          if (vscode.workspace.getConfiguration('aiQuotaMonitor').get(`${provider}Mode`, 'auto') === 'off') source.available = false;
        }
        view.render();
        void poll();
      }
    }),
    vscode.commands.registerCommand('aiQuotaMonitor.refresh', () => vscode.window.withProgress({
      location: { viewId: 'aiQuotaMonitor.summary' }, title: t('source.refreshing')
    }, poll)),
    vscode.commands.registerCommand('aiQuotaMonitor.manual', async () => {
      const entry = await editManualQuotas(sources.google);
      if (!entry) return;
      const entries = storage.get(STORAGE.manual, []).filter((group) => group.id !== entry.id);
      if (entry.group) entries.push(entry.group);
      try {
        await storage.update(STORAGE.manual, entries);
        sources.google.manual = entries;
        if (!entries.length) void poll();
        if (entries.length && vscode.workspace.getConfiguration('aiQuotaMonitor').get('googleMode', 'auto') !== 'off') sources.google.available = true;
        view.render();
        void notify();
      } catch {
        void vscode.window.showWarningMessage(t('error.saveManual'));
      }
    })
  );
  view.render();
  tick();
}

module.exports = { activate };
