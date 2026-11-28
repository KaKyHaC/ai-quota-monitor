'use strict';

const vscode = require('vscode');
const { visibleGroups, planBars } = require('./quota');
const { chartHtml } = require('./chart');
const {
  PROVIDERS, PROVIDER_ICONS, PACE, FRESHNESS, number, dateTime, age, percent, windowDetails,
  quotaLevels, highestQuotaLevel, icon, planIcons, ringIcon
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
    return row(id, group.name, { description, children: detailRows(id, group, now), expanded: group === primary });
  });
  if (source.error) children.unshift(row(`${provider}/error`, source.error, { icon: 'info' }));
  if (!children.length) children.push(row(`${provider}/waiting`, 'Ожидаем первое обновление.'));
  return row(provider, PROVIDERS[provider], { children, expanded: true });
}

function setStatus(item, provider, source, now) {
  const group = chooseGroup(provider, visibleGroups(source, now));
  const label = group?.name ?? (provider === 'google' ? 'Gemini' : PROVIDERS[provider]);
  const five = group?.fiveHour?.remaining;
  const severity = highestQuotaLevel(quotaLevels(group));
  item.color = severity ? new vscode.ThemeColor(`charts.${severity}`) : undefined;
  item.text = `${icon(PROVIDER_ICONS[provider])} ${planIcons(planBars(group ?? {}))} ${ringIcon(five)} ${percent(five)}`;

  const weekDetails = `Неделя · ${windowDetails(group?.weekly, now)}`;
  const dailyDetails = group?.budget ?
    `День ${group.budget.day} из 7 · доступно ${percent(group.budget.available)} недельного лимита до ${dateTime.format(group.budget.endsAt)}` :
    'Дневной бюджет · нет актуального расчёта';
  const fiveDetails = `5 часов · ${windowDetails(group?.fiveHour, now)}`;
  const freshness = group && `${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)} · ${age(now - group.observedAt)} назад`;
  item.accessibilityInformation = {
    label: [label, weekDetails, dailyDetails, fiveDetails, freshness].filter(Boolean).join('. '),
    role: 'button'
  };
  item.tooltip = [
    label, weekDetails, dailyDetails, fiveDetails, freshness,
    group?.budget && PACE[group.budget.pace], source.error,
    !group && !source.error && 'Ожидаем первое обновление.',
    'Семь столбцов показывают недельный остаток. Расход идёт слева направо, метка выделяет текущий день.',
    'Цвет показывает самый срочный из трёх лимитов.',
    'Нажмите, чтобы открыть обзор.'
  ].filter(Boolean).join('\n');
}

function createView(context, readSources) {
  const changes = new vscode.EventEmitter();
  const summaryId = 'aiQuotaMonitor.summary';
  const chartId = 'aiQuotaMonitor.chart';
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  let chartView;
  let lastChartHtml;

  function renderChart(sources, now) {
    if (!chartView) return;
    const webview = chartView.webview;
    const groups = Object.entries(sources).flatMap(([provider, source]) =>
      visibleGroups(source, now).map((group) => [provider, group]));
    const html = chartHtml(groups, {
      stylesheet: webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.css')),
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
      view.webview.options = { localResourceRoots: [media] };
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
        return Object.entries(readSources()).map(([provider, source]) => providerRows(provider, source, now));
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
  const status = Object.fromEntries(Object.keys(PROVIDERS).map((provider, index) => {
    const item = vscode.window.createStatusBarItem(`aiQuotaMonitor.${provider}`, vscode.StatusBarAlignment.Left, 60 - index);
    item.name = `AI Quotas · ${PROVIDERS[provider]}`;
    item.command = `${chartId}.focus`;
    item.show();
    return [provider, item];
  }));
  context.subscriptions.push(tree, chart, changes, ...Object.values(status));

  return {
    render() {
      const now = Date.now();
      const sources = readSources();
      for (const [provider, source] of Object.entries(sources)) setStatus(status[provider], provider, source, now);
      renderChart(sources, now);
      changes.fire();
    }
  };
}

module.exports = { createView, PROVIDERS, PACE };
