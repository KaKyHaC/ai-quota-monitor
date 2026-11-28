'use strict';

const { contributes: { icons } } = require('../package.json');
const { DAILY_SHARE, planBars } = require('./quota');
const { PROVIDERS, FRESHNESS, dateTime, age, percent, quotaLevels, groupIcon } = require('./presentation');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}

function providerIcon(provider, group) {
  const id = groupIcon(provider, group);
  const codepoint = icons[id].default.fontCharacter.slice(1);
  return `<span class="provider-icon" aria-hidden="true">&#x${codepoint};</span>`;
}

function progressAttributes(value, label, valueText = percent(value)) {
  return `role="progressbar" aria-label="${label}" aria-valuenow="${value}" aria-valuetext="${valueText}"`;
}

function CircularProgressBar(value, level) {
  const attributes = value === undefined ? 'role="img" aria-label="5 часов · нет данных"' :
    progressAttributes(value, '5 часов');
  const arc = value > 0 ? `<circle class="ring-fill" cx="30" cy="30" r="26" pathLength="100"
    ${value < 100 ? `stroke-dasharray="${value} 100"` : ''} />` : '';
  return `<div class="circular-progress">
    <div class="ring tone-${level}" ${attributes}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle class="ring-track${value === undefined ? ' missing' : ''}" cx="30" cy="30" r="26" />
        ${arc}
      </svg>
      <span aria-hidden="true">${percent(value)}</span>
    </div>
    <span class="metric-label" aria-hidden="true">5 часов</span>
  </div>`;
}

function dayPlan(group, levels) {
  const bars = planBars(group);
  const budget = group.budget;
  const remaining = percent(budget ? budget.available / DAILY_SHARE * 100 : undefined);
  const days = (bars ?? []).map((bar) => {
    const label = `День ${bar.day}${bar.current ? ', текущий' : ''}`;
    const value = bar.fraction * 100;
    const valueText = `${percent(value)} доли столбца`;
    return `<li class="column${bar.current ? ' current' : ''}" title="${label} · ${valueText}">
      <div class="bar-track tone-${bar.current ? levels.day : levels.week}"
        ${progressAttributes(value, label, valueText)}><div class="bar-fill" style="height:${value}%"></div></div>
      <span aria-hidden="true">${bar.day}</span>
    </li>`;
  });
  return `<div class="day-plan"${budget ? ` title="День ${budget.day} из 7 · до ${dateTime.format(budget.endsAt)}"` : ''}>
    ${bars ? `<ol class="bars" aria-label="Дни цикла">${days.join('')}</ol>` : '<p class="unavailable">Дневной план · —</p>'}
    <div class="daily-number"><strong class="tone-${levels.day}">${remaining}</strong>
      <span class="metric-label">Доступно сегодня</span></div>
    <p class="reset">${budget ? `До ${new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' }).format(budget.endsAt)} · день ${budget.day} из 7` : 'Нет актуального расчёта'}</p>
  </div>`;
}

function resetText(window, now) {
  if (!window) return 'Нет данных';
  if (!window.resetAt) return 'Время сброса неизвестно';
  return `Сброс через ${age(window.resetAt - now)}`;
}

function chartCard(provider, group, selected, now) {
  const levels = quotaLevels(group);
  const week = group.weekly?.remaining;
  const weekTrack = week === undefined ? '<div class="week-track missing" role="img" aria-label="Неделя · нет данных"></div>' :
    `<div class="week-track tone-${levels.week}" ${progressAttributes(week, 'Неделя')}>
      <div class="week-fill" style="width:${week}%"></div></div>`;
  const label = group.name === PROVIDERS[provider] ? group.name : `${PROVIDERS[provider]} · ${group.name}`;
  const freshness = group.freshness === 'live' ? `Обновлено ${age(now - group.observedAt)} назад` : FRESHNESS[group.freshness];
  return `<article class="card" aria-label="${escape(label)}">
    <div class="card-header"><h3 title="${escape(label)}">${providerIcon(provider, group)}<span>${escape(group.name)}</span></h3>
    </div>
    <div class="week">
      <div class="week-label" aria-hidden="true"><strong class="tone-${levels.week}">${percent(week)}</strong>
        <span class="metric-label">Осталось на неделю</span></div>
      ${weekTrack}
      <p class="reset">${resetText(group.weekly, now)}</p>
    </div>
    <div class="chart">${dayPlan(group, levels)}<div class="five-window">${CircularProgressBar(group.fiveHour?.remaining, levels.five)}
      <p class="reset">${resetText(group.fiveHour, now)}</p></div></div>
    <footer class="card-footer">
      <label class="status-toggle" title="Показывать в нижней строке">
        <input type="checkbox" data-provider="${escape(provider)}" data-group="${escape(group.id)}" ${selected ? 'checked' : ''}
          aria-label="Показывать ${escape(label)} в нижней строке">
        <span>В нижней строке</span>
      </label>
      <p class="freshness${group.freshness.includes('stale') ? ' stale' : ''}" title="${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)}">${freshness}</p>
    </footer>
  </article>`;
}

function chartHtml(groups, { stylesheet, script, cspSource, now = Date.now() }) {
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${escape(cspSource)} 'unsafe-inline'; font-src ${escape(cspSource)}; script-src ${escape(cspSource)}">
    <link rel="stylesheet" href="${escape(stylesheet)}">
    <title>Обзор AI Quotas</title>
  </head><body><main aria-label="Обзор AI Quotas">
    ${groups.map(([provider, group, selected]) => chartCard(provider, group, selected, now)).join('') ||
      '<p class="unavailable">Ожидаем данные о квотах.</p>'}
  </main>${script ? `<script src="${escape(script)}"></script>` : ''}</body></html>`;
}

module.exports = { chartHtml };
