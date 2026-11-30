'use strict';

const { t, locale } = require('./i18n');
const { contributes: { icons } } = require('../package.json');
const { DAILY_SHARE, planBars } = require('./quota');
const { PROVIDERS, FRESHNESS, dateTime, age, percent, isCurrent, groupIcon } = require('./presentation');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}

const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
const graphemes = new Intl.Segmenter(locale, { granularity: 'grapheme' });
const dayOfMonth = new Intl.DateTimeFormat(locale, { day: '2-digit' });

function smoothTone(value) {
  if (value === undefined) return 'var(--muted)';
  const remaining = Math.max(0, Math.min(100, value));
  const left = remaining <= 50 ? 'red' : 'yellow';
  const right = remaining <= 50 ? 'yellow' : 'green';
  const weight = remaining <= 50 ? remaining * 2 : (remaining - 50) * 2;
  return `color-mix(in srgb, var(--vscode-charts-${left}) ${100 - weight}%, var(--vscode-charts-${right}))`;
}

function noWrap(text) {
  return `<span class="nowrap">${escape(text)}</span>`;
}

function providerIcon(provider, group, brandIcons) {
  const isShared = provider === 'google' && /claude/i.test(group?.name ?? '') && /gpt/i.test(group?.name ?? '');
  const brands = isShared ? ['claude', 'openai'] : provider === 'codex' ? ['codex'] :
    provider === 'google' && /gemini/i.test(`${group?.id ?? ''} ${group?.name ?? ''}`) ? ['gemini'] : [];
  if (brands.length && brands.every((name) => brandIcons[name])) {
    return `<span class="provider-brands" aria-hidden="true">${brands.map((name) =>
      `<img class="provider-brand provider-brand-${name}" src="${escape(brandIcons[name])}" alt="">`).join('')}</span>`;
  }
  const id = groupIcon(provider, group);
  const codepoint = icons[id].default.fontCharacter.slice(1);
  return `<span class="provider-icon" aria-hidden="true">&#x${codepoint};</span>`;
}

function progressAttributes(value, label, valueText = percent(value)) {
  return `role="progressbar" aria-label="${label}" aria-valuenow="${value}" aria-valuetext="${valueText}"`;
}

function CircularProgressBar(value, level) {
  const attributes = value === undefined ? `role="img" aria-label="${escape(t('quota.fiveHoursNoData'))}"` :
    progressAttributes(value, t('quota.fiveHours'));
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
    <span class="metric-label" aria-hidden="true">${t('quota.fiveHours')}</span>
  </div>`;
}

function dayPlan(group) {
  const bars = planBars(group);
  const budget = group.budget;
  const days = (bars ?? []).map((bar) => {
    const dayLabel = t(bar.current ? 'cycle.currentDay' : 'cycle.day', bar.day);
    const label = bar.start === undefined ? dayLabel :
      `${dayLabel} · ${dateTime.format(bar.start)} – ${dateTime.format(bar.end)}`;
    const value = bar.fraction * 100;
    const valueText = t('cycle.barFraction', percent(value));
    return `<li class="column${bar.current ? ' current' : ''}" title="${escape(`${label} · ${valueText}`)}">
      <span class="bar-weekday" aria-hidden="true">${bar.start === undefined ? '' : escape([...graphemes.segment(weekday.format(bar.start))].slice(0, 2).map(part => part.segment).join(''))}</span>
      <div class="bar-slot"><div class="bar-track tone-${bar.current ? 'day' : 'week'}" style="height:${bar.height * 100}%; bottom:${(1 - bar.offset - bar.height) * 100}%"
        ${progressAttributes(value, escape(label), escape(valueText))}><div class="bar-fill" style="height:${value}%"></div></div></div>
      <span aria-hidden="true">${bar.start === undefined ? bar.day : escape(dayOfMonth.format(bar.start))}</span>
    </li>`;
  });
  return `<div class="day-plan"${budget ? ` title="${escape(t('cycle.dayUntil', budget.day, dateTime.format(budget.endsAt), budget.days ?? 7))}"` : ''}>
    ${bars ? `<ol class="bars" style="--day-count:${bars.length}" aria-label="${t('cycle.days')}">${days.join('')}</ol>` : `<p class="unavailable">${t('cycle.planUnavailable')}</p>`}

  </div>`;
}

function resetText(window, now) {
  if (!window) return t('common.noData');
  if (!window.resetAt) return `<span title="${escape(t('quota.resetUnknown'))}" aria-label="${escape(t('quota.resetUnknown'))}"><span aria-hidden="true">⏱ —</span></span>`;
  const duration = age(window.resetAt - now);
  return `<span class="nowrap" title="${escape(t('quota.resetsIn', duration))}" aria-label="${escape(t('quota.resetsIn', duration))}"><span aria-hidden="true">⏱</span> ${duration.replace(/ /g, '\u00a0')}</span>`;
}

function chartCard(provider, group, selected, now, brandIcons) {
  const budget = group.budget;
  const daily = budget ? budget.available / DAILY_SHARE * 100 : undefined;
  const deficit = budget && Number.isFinite(budget.allowance) && Number.isFinite(budget.spent) ?
    Math.min(0, (budget.allowance - budget.spent) / DAILY_SHARE * 100) : 0;
  const dailyPart = daily === undefined ? undefined : Math.min(100, daily);
  const extra = deficit < 0 ? deficit : Math.max(0, (daily ?? 0) - 100);
  const extraText = Math.abs(extra) >= 0.05 ? `${extra < 0 ? '−' : '+'}${percent(Math.abs(extra))}` : '';
  const dailyDescription = extraText ? t('budget.dailyWithExtra', percent(dailyPart), extraText) : t('budget.dailyOnly', percent(dailyPart));
  const fresh = isCurrent(group);
  const tones = {
    week: smoothTone(fresh ? group.weekly?.remaining : undefined),
    day: smoothTone(fresh ? daily : undefined),
    five: smoothTone(fresh ? group.fiveHour?.remaining : undefined)
  };
  const toneStyle = Object.entries(tones).map(([name, tone]) => `--${name}-tone:${tone}`).join(';');
  const week = group.weekly?.remaining;
  const weekTrack = week === undefined ? `<div class="week-track missing" role="img" aria-label="${t('quota.weekNoData')}"></div>` :
    `<div class="week-track tone-week" ${progressAttributes(week, t('quota.week'))}>
      <div class="week-fill" style="width:${week}%"></div></div>`;
  const label = group.name === PROVIDERS[provider] ? group.name : `${PROVIDERS[provider]} · ${group.name}`;
  const elapsed = age(now - group.observedAt);
  const compactElapsed = locale === 'en' ? elapsed.replace(/\bmin\b/g, 'm') : elapsed;
  const freshness = group.freshness === 'live' ?
    `<span class="refresh-icon" aria-hidden="true">↻</span> ${noWrap(t('common.ago', compactElapsed))}` :
    FRESHNESS[group.freshness];
  return `<article class="card" style="${toneStyle}" aria-label="${escape(label)}">
    <div class="card-header"><h3 title="${escape(label)}">${providerIcon(provider, group, brandIcons)}<span>${escape(group.name)}</span></h3>
    <div class="header-actions">      <button type="button" class="freshness${group.freshness.includes('stale') ? ' stale' : ''}" data-action="refresh" aria-label="${escape(`${t('source.refreshing')} · ${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)}`)}" title="${escape(`${t('source.refreshing')} · ${FRESHNESS[group.freshness]} · ${dateTime.format(group.observedAt)}`)}">${freshness}</button>
      <label class="status-toggle" title="${t('status.show')}">
        <input type="checkbox" data-provider="${escape(provider)}" data-group="${escape(group.id)}" ${selected ? 'checked' : ''}
          aria-label="${escape(t('status.showGroup', label))}">
        <svg class="pin-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16 3 21 8l-2 1-2 5 1 3-3 1-3-3-6 6-1-1 6-6-3-3 1-3 3 1 5-2z"/></svg>
      </label>
</div></div>
    <div class="week">
      <div class="week-label" aria-hidden="true"><strong class="tone-week">${percent(week)}</strong>
        <span class="metric-label">${t('quota.weeklyRemaining')}</span></div>
      ${weekTrack}
      <div class="week-meta">
        <span class="reset">${resetText(group.weekly, now)}</span>
        ${group.budget ? `<span class="day-meta"${group.weekly?.resetAt ? ` title="${escape(t('quota.resetAtIn', dateTime.format(group.weekly.resetAt), age(group.weekly.resetAt - now)))}"` : ''}>${noWrap(t('cycle.dayFraction', group.budget.day, group.budget.days ?? 7))}${group.weekly?.resetAt ? ` ${noWrap(t('cycle.until', clock.format(group.weekly.resetAt)))}` : ''}</span>` : ''}
      </div>
    </div>
    <div class="chart"><div class="daily-column">${dayPlan(group)}
    <div class="daily-summary" style="--day-count:${planBars(group)?.length ?? 7}">
      <div class="daily-number" role="img" title="${escape(dailyDescription)}" aria-label="${escape(dailyDescription)}"><span class="daily-primary" aria-hidden="true"><strong class="tone-day">${percent(dailyPart)}</strong>
        <span class="metric-label">${escape(t('budget.dailyCompact'))}</span></span>${extraText ? `<span class="daily-extra-group" aria-hidden="true"><span class="daily-separator">·</span><strong class="daily-extra ${fresh ? (extra < 0 ? 'negative' : 'positive') : 'neutral'}">${extraText}</strong><span class="metric-label extra-label">${escape(t('budget.extraCompact'))}</span></span>` : ''}</div>
      ${group.budget ? '' : `<p class="reset">${t('budget.unavailable')}</p>`}
    </div></div>
    <div class="five-window">${CircularProgressBar(group.fiveHour?.remaining, 'five')}
      <p class="reset five-reset">${resetText(group.fiveHour, now)}</p>
    </div></div>

  </article>`;
}

function chartHtml(groups, { stylesheet, script, cspSource, brandIcons = {}, now = Date.now() }) {
  return `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${escape(cspSource)} 'unsafe-inline'; font-src ${escape(cspSource)}; img-src ${escape(cspSource)}; script-src ${escape(cspSource)}">
    <link rel="stylesheet" href="${escape(stylesheet)}">
    <title>${t('chart.title')}</title>
  </head><body><main aria-label="${t('chart.title')}">
    ${groups.map(([provider, group, selected]) => chartCard(provider, group, selected, now, brandIcons)).join('') ||
      `<p class="unavailable">${t('chart.waitingData')}</p>`}
  </main>${script ? `<script src="${escape(script)}"></script>` : ''}</body></html>`;
}

module.exports = { chartHtml };
