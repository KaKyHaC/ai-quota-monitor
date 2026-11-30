'use strict';

const vscode = require('vscode');
const { t } = require('./i18n');
const { visibleGroups, planBars } = require('./quota');
const { chartHtml } = require('./chart');
const { tooltipCard } = require('./tooltip-card');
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

function statusTooltip(label, source, group, now) {
  const md = new vscode.MarkdownString();
  md.supportThemeIcons = true;
  md.supportHtml = true;
  const text = value => md.appendText(String(value));
  const bold = value => { md.appendMarkdown('**'); text(value); md.appendMarkdown('**'); };
  const line = () => md.appendMarkdown('  \n');
  const warning = value => {
    md.appendMarkdown('<span style="color:var(--vscode-editorWarning-foreground);">');
    text(value);
    md.appendMarkdown('</span>');
  };
  if (group) {
    const uri = tooltipCard(group, now, vscode.window.activeColorTheme?.kind);
    md.appendMarkdown(`![${label.replace(/[\[\]\\]/g, '\\$&')}](${uri})\n\n`);
    if (group.budget) { text(PACE[group.budget.pace]); md.appendMarkdown('\n\n'); }
    if (source.error) { warning(source.error); md.appendMarkdown('\n\n'); }
    text(`${FRESHNESS[group.freshness]} · ${t('time.dateAndAge', dateTime.format(group.observedAt), age(now - group.observedAt))}`);
    md.appendMarkdown('\n\n');
    const words = t('status.helpShort').split(/\s+/);
    let width = 0;
    for (const word of words) {
      if (width && width + word.length + 1 > 38) { line(); width = 0; }
      if (width) { text(' '); width++; }
      text(word); width += word.length;
    }
    line(); text(t('status.openOverview'));
    return md;
  }
  bold(label);
  if (group?.budget) {
    line();
    const pace = group.budget.pace;
    md.appendMarkdown(pace === 'slow' ? '$(warning) ' : pace === 'reserve' ? '$(arrow-up) ' : '$(check) ');
    if (pace === 'slow') warning(PACE[pace]); else text(PACE[pace]);
  }
  md.appendMarkdown('\n\n---\n\n');
  const windowBlock = (window, key, labelKey) => {
    bold(window ? t(key, percent(window.remaining)) : `${t(labelKey)} · ${t('common.noData')}`);
    if (window) {
      line();
      text(window.resetAt ? t('status.resetLine', age(window.resetAt - now), dateTime.format(window.resetAt)) : t('quota.resetNotProvided'));
    }
    md.appendMarkdown('\n\n');
  };
  windowBlock(group?.weekly, 'status.weekLine', 'quota.week');
  if (group?.budget) {
    bold(t('status.dailyLine', percent(group.budget.available)));
    line();
    text(t('status.dayLine', group.budget.day, group.budget.days, dateTime.format(group.budget.endsAt)));
  } else bold(t('budget.statusUnavailable'));
  md.appendMarkdown('\n\n');
  windowBlock(group?.fiveHour, 'status.fiveLine', 'quota.fiveHours');
  md.appendMarkdown('---\n\n');
  if (group) {
    const freshness = `${FRESHNESS[group.freshness]} · ${t('time.dateAndAge', dateTime.format(group.observedAt), age(now - group.observedAt))}`;
    if (group.freshness === 'stale' || group.freshness === 'manual-stale') warning(freshness);
    else { md.appendMarkdown('*'); text(freshness); md.appendMarkdown('*'); }
    md.appendMarkdown('\n\n');
  }
  if (source.error) { warning(source.error); md.appendMarkdown('\n\n'); }
  if (!group && !source.error) { text(t('source.waitingFirst')); md.appendMarkdown('\n\n'); }
  text(t('status.helpShort')); line(); text(t('status.openOverview'));
  return md;
}

function setStatus(item, provider, source, group, now, tooltipStyle) {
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
  item.tooltip = tooltipStyle === 'text' ? [label, weekDetails, dailyDetails, fiveDetails, freshness,
    group?.budget && PACE[group.budget.pace], source.error,
    !group && !source.error && t('source.waitingFirst'), t('status.weeklyBarsHelp'),
    t('status.colorHelp'), t('status.openOverview')].filter(Boolean).join('\n') :
    statusTooltip(label, source, group, now);
}

function createView(context, readSources, readMode = () => 'calendar', readTooltipStyle = () => 'visual') {
  const changes = new vscode.EventEmitter();
  const summaryId = 'aiQuotaMonitor.summary';
  const chartId = 'aiQuotaMonitor.chart';
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  let chartView;
  let lastChartHtml;
  const status = new Map();
  if (vscode.window.onDidChangeActiveColorTheme) {
    context.subscriptions.push(vscode.window.onDidChangeActiveColorTheme(() => render()));
  }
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
      stylesheet: `${webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.css'))}?v=046-daily2`,
      script: `${webview.asWebviewUri(vscode.Uri.joinPath(media, 'chart.js'))}?v=046-daily2`,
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
        if (message?.type === 'refresh') {
          void vscode.commands.executeCommand('aiQuotaMonitor.refresh');
          return;
        }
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
        setStatus(item, provider, source, group, now, readTooltipStyle());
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
