'use strict';

const vscode = require('vscode');
const { DAY, HOUR, visibleGroups, planBars } = require('./quota');

const PROVIDERS = { codex: 'Codex', google: 'Antigravity' };
const PACE = { slow: 'Снизить темп', reserve: 'Можно увеличить темп', normal: 'В пределах бюджета' };
const FRESHNESS = {
  live: 'Автоматически', stale: 'Устаревшие данные',
  manual: 'Введено вручную', 'manual-stale': 'Введено вручную · устарело'
};
const number = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });

function age(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (ms >= DAY) return `${Math.floor(ms / DAY)} д ${Math.floor((ms % DAY) / HOUR)} ч`;
  if (ms >= HOUR) return `${Math.floor(ms / HOUR)} ч ${minutes % 60} мин`;
  return `${minutes} мин`;
}

function windowDetails(window, now) {
  if (!window) return 'Нет данных';
  const reset = window.resetAt ? `Сброс ${dateTime.format(window.resetAt)} · через ${age(window.resetAt - now)}` :
    'Время сброса не предоставлено';
  return `Осталось ${number.format(window.remaining)}% · ${reset}`;
}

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
    description: budget ? `${number.format(budget.available)} п. п. · день ${budget.day} из 7` : 'Нет актуального расчёта',
    tooltip: budget ? `Доступно до ${dateTime.format(budget.endsAt)}\n` +
      `Потрачено за цикл ${number.format(budget.spent)} п. п. из плановых ${number.format(budget.allowance)} п. п.` :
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
  const groups = visibleGroups(source, now);
  const group = chooseGroup(provider, groups);
  const display = provider === 'google' ? 'Gemini' : 'Codex';
  const paceIcon = { slow: '$(warning) ', reserve: '$(arrow-up) ' }[group?.budget?.pace];
  const icon = paceIcon ?? (group?.freshness === 'live' ? '' :
    group?.freshness === 'manual' ? '$(edit) ' : '$(history) ');
  const format = (window) => window ? `${number.format(window.remaining)}%` : '—';
  const label = group && provider === 'google' && !/^gemini(?: models)?$/i.test(group.name) ? group.name : display;
  const safeLabel = label.replace(/\$\(/g, '(');
  const bars = planBars(group ?? {});
  const blocks = bars ? bars.map((bar) => bar.elapsed ? '·' : '▁▂▃▄▅▆▇█'[Math.round(bar.fraction * 7)]).join('') : '·······';
  const five = group?.fiveHour?.remaining;
  const circle = five === undefined ? '◌' : five < 12.5 ? '○' : five < 37.5 ? '◔' : five < 62.5 ? '◑' : five < 87.5 ? '◕' : '●';
  const daily = group?.budget?.available;
  const severity = daily !== undefined && daily <= 0 || five !== undefined && five < 20 ? 'red' :
    daily !== undefined && daily < (100 / 7) * 0.25 || five !== undefined && five <= 50 ? 'yellow' : 'green';
  item.color = (group?.freshness === 'live' || group?.freshness === 'manual') && (group?.budget || group?.fiveHour) ? new vscode.ThemeColor({ red: 'charts.red', yellow: 'charts.yellow', green: 'charts.green' }[severity]) : undefined;
  item.text = `${icon}${safeLabel} ${blocks} ${circle}${format(group?.fiveHour)}`;
  item.tooltip = group ? [group.name, `5 часов · ${windowDetails(group.fiveHour, now)}`,
    `Неделя · ${windowDetails(group.weekly, now)}`, group.budget && PACE[group.budget.pace],
    `${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)} · ${age(now - group.observedAt)} назад`,
    group.budget && `День ${group.budget.day} из 7 · доступно ${number.format(group.budget.available)} п. п. до ${dateTime.format(group.budget.endsAt)}`,
    'Столбцы — остаток по дневному плану, слева направо дни цикла. Точка — прошедший день. Круг и процент — остаток на 5 часов.',
    'Зелёный — запас достаточен, жёлтый — запас снижается, красный — дневной бюджет исчерпан или в пятичасовом окне менее 20%.',
    'Нажмите, чтобы открыть подробную сводку.', source.error].filter(Boolean).join('\n') : source.error || 'Ожидаем первое обновление.';
}

function createView(context, readSources) {
  const changes = new vscode.EventEmitter();
  const summaryId = 'aiQuotaMonitor.summary';
  let chartView;
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  function renderChart() {
    if (!chartView) return;
    const now = Date.now();
    const sections = Object.entries(readSources()).flatMap(([provider, source]) => visibleGroups(source, now).map((group) => {
      const bars = planBars(group);
      const five = group.fiveHour?.remaining;
      const fiveColor = five === undefined ? 'var(--vscode-descriptionForeground)' : five < 20 ? 'var(--vscode-charts-red)' : five <= 50 ? 'var(--vscode-charts-yellow)' : 'var(--vscode-charts-green)';
      const dayColor = group.budget?.available <= 0 ? 'var(--vscode-charts-red)' : group.budget?.available < (100 / 7) * .25 ? 'var(--vscode-charts-yellow)' : 'var(--vscode-charts-green)';
      const barHtml = bars ? bars.map((bar) => `<div class="column${bar.current ? ' current' : ''}"><div class="track"><div class="fill" style="height:${Math.round(bar.fraction * 100)}%;background:${bar.elapsed ? 'var(--vscode-descriptionForeground)' : dayColor}"></div></div><small>${bar.day}</small></div>`).join('') : '<span>Нет актуального дневного плана</span>';
      const ring = five === undefined ? '—' : `${number.format(five)}%`;
      return `<section><h3>${escape(PROVIDERS[provider])} · ${escape(group.name)}</h3><div class="chart"><div class="bars">${barHtml}</div><div class="ring" style="--ring-color:${fiveColor};--ring-value:${five ?? 0}%"><span>${escape(ring)}</span></div></div><div class="caption">Дни цикла · выделен текущий <span>5 часов</span></div><p>${escape(FRESHNESS[group.freshness])} · ${escape(dateTime.format(group.observedAt))}</p></section>`;
    }));
    chartView.webview.html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:0 12px}section{border-bottom:1px solid var(--vscode-panel-border);padding:8px 0 12px}h3{font-size:12px;margin:6px 0 12px}.chart{display:flex;align-items:center;justify-content:space-between;gap:12px}.bars{display:flex;gap:4px;height:54px;align-items:end}.column{width:13px;text-align:center;opacity:.8}.column.current{opacity:1;outline:1px solid var(--vscode-focusBorder);outline-offset:2px}.track{height:36px;background:var(--vscode-editorWidget-background);display:flex;align-items:end}.fill{width:100%;min-height:1px}small{font-size:10px}.ring{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--ring-color) var(--ring-value),var(--vscode-editorWidget-background) 0)}.ring span{width:40px;height:40px;border-radius:50%;background:var(--vscode-sideBar-background);display:grid;place-items:center;font-size:10px}.caption{display:flex;justify-content:space-between;font-size:10px;margin-top:8px;color:var(--vscode-descriptionForeground)}p{font-size:10px;color:var(--vscode-descriptionForeground);margin:8px 0 0}</style></head><body>${sections.join('') || '<p>Ожидаем данные о квотах.</p>'}</body></html>`;
  }
  const chart = vscode.window.registerWebviewViewProvider('aiQuotaMonitor.chart', {
    resolveWebviewView(view) { chartView = view; renderChart(); view.onDidDispose(() => { chartView = undefined; }); }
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
    item.command = `${summaryId}.focus`;
    item.show();
    return [provider, item];
  }));
  context.subscriptions.push(tree, chart, changes, ...Object.values(status));

  return {
    render() {
      const now = Date.now();
      for (const [provider, source] of Object.entries(readSources())) setStatus(status[provider], provider, source, now);
      renderChart();
      changes.fire();
    }
  };
}

module.exports = { createView, PROVIDERS, PACE };
