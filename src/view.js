'use strict';

const vscode = require('vscode');
const { t } = require('./i18n');
const { visibleGroups, planBars } = require('./quota');
const { chartHtml } = require('./chart');
const {
  PROVIDERS, PACE, FRESHNESS, number, dateTime, age, percent, windowDetails,
  quotaLevels, highestQuotaLevel, icon, planIcons, ringIcon, groupIcon
} = require('./presentation');

function chooseGroup(provider, groups) {
  const candidates = provider === 'google' ? groups.filter((group) => /gemini/i.test(`${group.id} ${group.name}`)) : groups;
  return candidates.filter((group) => group.weekly || group.fiveHour).sort((left, right) =>
    (left.weekly?.remaining ?? Infinity) - (right.weekly?.remaining ?? Infinity) ||
    (left.fiveHour?.remaining ?? Infinity) - (right.fiveHour?.remaining ?? Infinity))[0] ?? candidates[0];
}

function row(id, label, { description, tooltip, icon, children, expanded, literal } = {}) {
  return { id, label, description, tooltip, icon, children, expanded, literal };
}

function detailRows(id, group, now) {
  const budget = group.budget;
  const rows = [
    row(`${id}/five`, '5 часов', { description: windowDetails(group.fiveHour, now) }),
    row(`${id}/week`, 'Неделя', { description: windowDetails(group.weekly, now) })
  ];
  rows.push(row(`${id}/daily`, 'Дневной бюджет', {
    description: budget ? `${percent(budget.available)} · день ${budget.day} из 7` : 'Нет актуального расчёта',
    tooltip: budget ? `Доступно до ${dateTime.format(budget.endsAt)}\n` +
      `Потрачено за цикл ${percent(budget.spent)} из плановых ${percent(budget.allowance)} недельного лимита` :
      'Для расчёта нужны свежие данные с временем недельного сброса.'
  }));
  if (budget) {
    rows.push(row(`${id}/pace`, PACE[budget.pace], { icon: { slow: 'warning', reserve: 'arrow-up', normal: 'check' }[budget.pace] }));
  }
  rows.push(row(`${id}/source`, FRESHNESS[group.freshness], {
    description: `${dateTime.format(group.observedAt)} · ${age(now - group.observedAt)} назад`
  }));
  return rows;
}

function providerRows(provider, source, now) {
  const groups = visibleGroups(source, now);
  const primary = chooseGroup(provider, groups);
  const children = groups.map((group) => {
    const id = `${provider}/${group.id}`;
    const description = group.weekly ? `Неделя ${number.format(group.weekly.remaining)}%` :
      group.fiveHour ? `5 ч ${number.format(group.fiveHour.remaining)}%` : 'Ожидаем свежие квоты';
    return row(id, group.name, { description, children: detailRows(id, group, now), expanded: group === primary, literal: true });
  });
  if (source.error) children.unshift(row(`${provider}/error`, source.error, { icon: 'info' }));
  if (!children.length) children.push(row(`${provider}/waiting`, 'Ожидаем первое обновление.'));
  return row(provider, PROVIDERS[provider], { children, expanded: true });
}

function setStatus(item, provider, source, group, now) {
  const label = group?.name ?? (provider === 'google' ? 'Gemini' : PROVIDERS[provider]);
  const five = group?.fiveHour?.remaining;
  const severity = highestQuotaLevel(quotaLevels(group));
  item.color = severity ? new vscode.ThemeColor(`charts.${severity}`) : undefined;
  item.text = `${icon(groupIcon(provider, group))} ${planIcons(planBars(group ?? {}))} ${ringIcon(five)} ${percent(five)}`;

  const weekDetails = `Неделя · ${windowDetails(group?.weekly, now)}`;
  const dailyDetails = group?.budget ?
    `День ${group.budget.day} из 7 · доступно ${percent(group.budget.available)} недельного лимита до ${dateTime.format(group.budget.endsAt)}` :
    'Дневной бюджет · нет актуального расчёта';
  const fiveDetails = `5 часов · ${windowDetails(group?.fiveHour, now)}`;
  const freshness = group && `${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)} · ${age(now - group.observedAt)} назад`;
  item.accessibilityInformation = {
    label: [label, ...[weekDetails, dailyDetails, fiveDetails, freshness].filter(Boolean).map(t)].join('. '),
    role: 'button'
  };
  item.tooltip = [
    weekDetails, dailyDetails, fiveDetails, freshness,
    group?.budget && PACE[group.budget.pace], source.error,
    !group && !source.error && 'Ожидаем первое обновление.',
    'Семь столбцов показывают недельный остаток. Расход идёт слева направо, метка выделяет текущий день.',
    'Цвет показывает самый срочный из трёх лимитов.',
    'Нажмите, чтобы открыть обзор.'
  ].filter(Boolean).map(t).join('\n');
  item.tooltip = `${label}\n${item.tooltip}`;
}

function createView(context, readSources) {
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
      const visible = source.available === false ? [] : visibleGroups(source, now);
      const primary = chooseGroup(provider, visible);
      return visible.map((group) => [provider, group, selected(provider, group, primary)]);
    });
    const html = chartHtml(groups, {
      stylesheet: webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.css')),
      script: webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.js')),
      now,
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
      lastChartHtml = undefined;
      view.webview.options = { enableScripts: true, localResourceRoots: [media] };
      view.webview.onDidReceiveMessage((message) => {
        const sources = readSources();
        if (message?.type !== 'setStatusVisibility' || typeof message.visible !== 'boolean' ||
            !Object.hasOwn(sources, message.provider) ||
            !visibleGroups(sources[message.provider], Date.now()).some((group) => group.id === message.groupId)) return;
        const key = groupKey(message.provider, message.groupId);
        visibility = { ...visibility, [key]: message.visible };
        const snapshot = visibility;
        render();
        pendingSave = pendingSave.then(() => context.globalState.update(visibilityKey, snapshot)).catch(() => {
          void vscode.window.showWarningMessage(t('AI Quotas · Не удалось сохранить выбор нижней строки.'));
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
        return Object.entries(readSources()).filter(([, source]) => source.available !== false).map(([provider, source]) => providerRows(provider, source, now));
      },
      getTreeItem(row) {
        const collapsible = row.children ? row.expanded ? vscode.TreeItemCollapsibleState.Expanded :
          vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None;
        const item = new vscode.TreeItem(row.literal ? row.label : t(row.label), collapsible);
        item.id = row.id;
        item.description = t(row.description);
        item.tooltip = row.literal ? `${row.label}${row.description ? `\n${t(row.description)}` : ''}` : t(row.tooltip ?? (row.description ? `${row.label}\n${row.description}` : row.label));
        if (row.icon) item.iconPath = new vscode.ThemeIcon(row.icon);
        return item;
      }
    }
  });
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
      const groups = source.available === false ? [] : visibleGroups(source, now);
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
