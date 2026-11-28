'use strict';

const { contributes: { icons } } = require('../package.json');
const { planBars } = require('./quota');
const { PROVIDERS, PROVIDER_ICONS, FRESHNESS, number, dateTime, percent, quotaLevels } = require('./presentation');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}

function providerIcon(provider) {
  const codepoint = icons[PROVIDER_ICONS[provider]].default.fontCharacter.slice(1);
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
    <span class="metric-label" aria-hidden="true">5 ч</span>
  </div>`;
}

function dayPlan(group, levels) {
  const bars = planBars(group);
  if (!bars) return '<p class="unavailable">Дневной план · —</p>';
  const { day, available, endsAt } = group.budget;
  const remaining = `${number.format(available)} п. п.`;
  const days = bars.map((bar) => {
    const label = `День ${bar.day}${bar.current ? ', текущий' : ''}`;
    if (bar.elapsed) return `<li class="column elapsed" title="${label} · прошёл">
      <span class="sr-only">${label} · прошёл</span><span class="elapsed-dot" aria-hidden="true"></span>
      <span aria-hidden="true">${bar.day}</span>
    </li>`;
    const value = bar.fraction * 100;
    const valueText = bar.current ? remaining : percent(value);
    return `<li class="column${bar.current ? ' current' : ''}" title="${label} · ${valueText}">
      <div class="bar-track tone-${bar.current ? levels.day : levels.week}"
        ${progressAttributes(value, label, valueText)}><div class="bar-fill" style="height:${value}%"></div></div>
      <span aria-hidden="true">${bar.day}</span>
    </li>`;
  });
  return `<div class="day-plan" title="День ${day} из 7 · до ${dateTime.format(endsAt)}">
    <ol class="bars" aria-label="Дни цикла">${days.join('')}</ol>
    <div class="daily-number"><span class="metric-label">День</span>
      <strong class="tone-${levels.day}">${remaining}</strong></div>
  </div>`;
}

function chartCard(provider, group) {
  const levels = quotaLevels(group);
  const week = group.weekly?.remaining;
  const weekTrack = week === undefined ? '<div class="week-track missing" role="img" aria-label="Неделя · нет данных"></div>' :
    `<div class="week-track tone-${levels.week}" ${progressAttributes(week, 'Неделя')}>
      <div class="week-fill" style="width:${week}%"></div></div>`;
  const label = group.name === PROVIDERS[provider] ? group.name : `${PROVIDERS[provider]} · ${group.name}`;
  return `<article class="card" aria-label="${escape(label)}">
    <h3 title="${escape(label)}">${providerIcon(provider)}<span>${escape(group.name)}</span></h3>
    <div class="week">
      <div class="week-label" aria-hidden="true"><span class="metric-label">Неделя</span>
        <strong class="tone-${levels.week}">${percent(week)}</strong></div>
      ${weekTrack}
    </div>
    <div class="chart">${dayPlan(group, levels)}${CircularProgressBar(group.fiveHour?.remaining, levels.five)}</div>
    <p class="freshness">${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)}</p>
  </article>`;
}

function chartHtml(groups, { stylesheet, cspSource }) {
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${escape(cspSource)} 'unsafe-inline'; font-src ${escape(cspSource)}">
    <link rel="stylesheet" href="${escape(stylesheet)}">
    <title>Обзор AI Quotas</title>
  </head><body><main aria-label="Обзор AI Quotas">
    ${groups.map(([provider, group]) => chartCard(provider, group)).join('') ||
      '<p class="unavailable">Ожидаем данные о квотах.</p>'}
  </main></body></html>`;
}

module.exports = { chartHtml };
