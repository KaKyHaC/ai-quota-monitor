'use strict';

const vscode = require('vscode');
const { t } = require('./i18n');
const { visibleGroups, planBars } = require('./quota');
const { chartHtml } = require('./chart');
const {
  PROVIDERS, PACE, FRESHNESS, number, dateTime, age, percent, windowDetails,
  quotaLevels, highestQuotaLevel, planIcons, ringIcon, statusProviderIcons
} = require('./presentation');

function chooseGroup(provider, groups) {
  const candidates = provider === 'google' ? groups.filter((group) => /gemini/i.test(`${group.id} ${group.name}`)) : groups;
  return candidates.filter((group) => group.weekly || group.fiveHour).sort((left, right) =>
    (left.weekly?.remaining ?? Infinity) - (right.weekly?.remaining ?? Infinity) ||
    (left.fiveHour?.remaining ?? Infinity) - (right.fiveHour?.remaining ?? Infinity))[0] ?? candidates[0];
}

function row(id, label, { description, tooltip, icon, children, expanded } = {}) {
  return { id, label, description, tooltip, icon, children, expanded };
}

function detailRows(id, group, now) {
  const budget = group.budget;
  const rows = [
    row(`${id}/five`, t('quota.fiveHours'), { description: windowDetails(group.fiveHour, now) }),
    row(`${id}/week`, t('quota.week'), { description: windowDetails(group.weekly, now) })
  ];
  rows.push(row(`${id}/daily`, t('budget.label'), {
    description: budget ? t('budget.dailyProgress', percent(budget.available), budget.day, budget.days) : t('budget.unavailable'),
    tooltip: budget ? t('budget.availableUntil', dateTime.format(budget.endsAt)) + '\n' +
      t('budget.spentPlanned', percent(budget.spent), percent(budget.allowance)) :
      t('budget.requiresFreshReset')
  }));
  if (budget) {
    rows.push(row(`${id}/pace`, PACE[budget.pace], { icon: { slow: 'warning', reserve: 'arrow-up', normal: 'check' }[budget.pace] }));
  }
  rows.push(row(`${id}/source`, FRESHNESS[group.freshness], {
    description: t('time.dateAndAge', dateTime.format(group.observedAt), age(now - group.observedAt))
  }));
  return rows;
}

function providerRows(provider, source, now, mode) {
  const groups = visibleGroups(source, now, mode);
  const primary = chooseGroup(provider, groups);
  const children = groups.map((group) => {
    const id = `${provider}/${group.id}`;
    const description = group.weekly ? t('quota.weekPercent', number.format(group.weekly.remaining)) :
      group.fiveHour ? t('quota.fiveHoursPercent', number.format(group.fiveHour.remaining)) : t('source.waitingFresh');
    return row(id, group.name, { description, children: detailRows(id, group, now), expanded: group === primary });
  });
  if (source.error) children.unshift(row(`${provider}/error`, source.error, { icon: 'info' }));
  if (!children.length) children.push(row(`${provider}/waiting`, t('source.waitingFirst')));
  return row(provider, PROVIDERS[provider], { children, expanded: true });
}

function setStatus(item, provider, source, group, now) {
  const label = group?.name ?? (provider === 'google' ? 'Gemini' : PROVIDERS[provider]);
  const five = group?.fiveHour?.remaining;
  const severity = highestQuotaLevel(quotaLevels(group));
  item.color = severity ? new vscode.ThemeColor(`charts.${severity}`) : undefined;
  item.text = `${statusProviderIcons(provider, group)} ${planIcons(planBars(group ?? {}))} ${ringIcon(five)} ${percent(five)}`;

  const weekDetails = t('quota.weekDetails', windowDetails(group?.weekly, now));
  const dailyDetails = group?.budget ?
    t('budget.statusDetails', group.budget.day, percent(group.budget.available), dateTime.format(group.budget.endsAt), group.budget.days) :
    t('budget.statusUnavailable');
  const fiveDetails = t('quota.fiveHoursDetails', windowDetails(group?.fiveHour, now));
  const freshness = group && `${FRESHNESS[group.freshness]} · ${t('time.dateAndAge', dateTime.format(group.observedAt), age(now - group.observedAt))}`;
  item.accessibilityInformation = {
    label: [label, weekDetails, dailyDetails, fiveDetails, freshness].filter(Boolean).join('. '),
    role: 'button'
  };
  item.tooltip = [
    label, weekDetails, dailyDetails, fiveDetails, freshness,
    group?.budget && PACE[group.budget.pace], source.error,
    !group && !source.error && t('source.waitingFirst'),
    t('status.weeklyBarsHelp'),
    t('status.colorHelp'),
    t('status.openOverview')
  ].filter(Boolean).join('\n');
}

function createView(context, readSources, readMode = () => 'calendar') {
  const changes = new vscode.EventEmitter();
  const summaryId = 'aiQuotaMonitor.summary';
  const chartId = 'aiQuotaMonitor.chart';
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  let chartView;
  let lastChartHtml;
  const status = new Map();
  const visibilityKey = 'statusVisibility.v1';
  let visibility = context.globalState.get(visibilityKey, {});
  let pendingSave = Promise.resolve();

  function groupKey(provider, groupId) {
    return JSON.stringify([provider, groupId]);
  }

  function selected(provider, group, primary) {
    return visibility[groupKey(provider, group.id)] ?? group.id === primary?.id;
  }


  function renderChart(sources, now) {
    if (!chartView) return;
    const webview = chartView.webview;
    const groups = Object.entries(sources).flatMap(([provider, source]) => {
      const visible = source.available === false ? [] : visibleGroups(source, now, readMode());
      const primary = chooseGroup(provider, visible);
      return visible.map((group) => [provider, group, selected(provider, group, primary)]);
    });
    const brandIcons = Object.fromEntries(['codex', 'openai', 'gemini', 'claude'].map((name) =>
      [name, webview.asWebviewUri(vscode.Uri.joinPath(media, 'brands', `${name}.svg`))]));
    const html = chartHtml(groups, {
      stylesheet: webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.css')),
      script: webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.js')),
      now,
      brandIcons,
      cspSource: webview.cspSource
    });
    if (html !== lastChartHtml) {
      webview.html = html;
      lastChartHtml = html;
    }
  }

  const chart = vscode.window.registerWebviewViewProvider(chartId, {
    resolveWebviewView(view) {
      chartView = view;
      view.title = t('view.overview');
      lastChartHtml = undefined;
      view.webview.options = { enableScripts: true, localResourceRoots: [media] };
      view.webview.onDidReceiveMessage((message) => {
        const sources = readSources();
        if (message?.type !== 'setStatusVisibility' || typeof message.visible !== 'boolean' ||
            !Object.hasOwn(sources, message.provider) ||
            !visibleGroups(sources[message.provider], Date.now(), readMode()).some((group) => group.id === message.groupId)) return;
        const key = groupKey(message.provider, message.groupId);
        visibility = { ...visibility, [key]: message.visible };
        const snapshot = visibility;
        render();
        pendingSave = pendingSave.then(() => context.globalState.update(visibilityKey, snapshot)).catch(() => {
          void vscode.window.showWarningMessage(t('error.saveStatusVisibility'));
        });
      }, undefined, context.subscriptions);
      renderChart(readSources(), Date.now());
      view.onDidDispose(() => {
        if (chartView === view) chartView = undefined;
      });
    }
  });
  const tree = vscode.window.createTreeView(summaryId, {
    showCollapseAll: true,
    treeDataProvider: {
      onDidChangeTreeData: changes.event,
      getChildren(item) {
        if (item) return item.children ?? [];
        const now = Date.now();
        return Object.entries(readSources()).filter(([, source]) => source.available !== false).map(([provider, source]) => providerRows(provider, source, now, readMode()));
      },
      getTreeItem(row) {
        const collapsible = row.children ? row.expanded ? vscode.TreeItemCollapsibleState.Expanded :
          vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None;
        const item = new vscode.TreeItem(row.label, collapsible);
        item.id = row.id;
        item.description = row.description;
        item.tooltip = row.tooltip ?? (row.description ? `${row.label}\n${row.description}` : row.label);
        if (row.icon) item.iconPath = new vscode.ThemeIcon(row.icon);
        return item;
      }
    }
  });
  tree.title = t('view.summary');
  context.subscriptions.push(tree, chart, changes, {
    dispose() {
      for (const item of status.values()) item.dispose();
      status.clear();
    }
  });

  function render() {
    const now = Date.now();
    const sources = readSources();
    const active = new Set();
    for (const [provider, source] of Object.entries(sources)) {
      const groups = source.available === false ? [] : visibleGroups(source, now, readMode());
      const primary = chooseGroup(provider, groups);
      for (const group of groups) {
        if (!selected(provider, group, primary)) continue;
        const key = groupKey(provider, group.id);
        active.add(key);
        let item = status.get(key);
        if (!item) {
          item = vscode.window.createStatusBarItem(`aiQuotaMonitor.group.${encodeURIComponent(key)}`,
            vscode.StatusBarAlignment.Left, provider === 'codex' ? 60 : 59);
          item.command = `${chartId}.focus`;
          status.set(key, item);
        }
        item.name = `AI Quotas · ${PROVIDERS[provider]} · ${group.name}`;
        setStatus(item, provider, source, group, now);
        item.show();
      }
    }
    for (const [key, item] of status) {
      if (!active.has(key)) {
        item.dispose();
        status.delete(key);
      }
    }
    renderChart(sources, now);
    changes.fire();
  }

  return { render };
}

module.exports = { createView, PROVIDERS, PACE };
