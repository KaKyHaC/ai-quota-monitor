'use strict';

const { t, locale } = require('./i18n');
const { DAY, HOUR, DAILY_SHARE } = require('./quota');

const PROVIDERS = { codex: 'Codex', google: 'Antigravity' };
const PROVIDER_ICONS = { codex: 'ai-quota-codex', google: 'ai-quota-gemini' };
const PACE = Object.fromEntries(Object.entries({ slow: 'pace.slow', reserve: 'pace.reserve', normal: 'pace.normal' }).map(([k, v]) => [k, t(v)]));
const FRESHNESS = {
  live: 'freshness.live', stale: 'freshness.stale',
  manual: 'freshness.manual', 'manual-stale': 'freshness.manualStale'
};
for (const key of Object.keys(FRESHNESS)) FRESHNESS[key] = t(FRESHNESS[key]);
const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });

function groupIcon(provider, group) {
  return provider === 'google' && /claude/i.test(group?.name ?? '') && /gpt/i.test(group?.name ?? '') ?
    'ai-quota-shared-models' : PROVIDER_ICONS[provider];
}

function statusProviderIcons(provider, group) {
  if (provider === 'google' && /claude/i.test(group?.name ?? '') && /gpt/i.test(group?.name ?? '')) {
    return icon('ai-quota-brand-claude') + icon('ai-quota-brand-openai');
  }
  if (provider === 'codex') return icon('ai-quota-brand-codex');
  if (provider === 'google' && /gemini/i.test(`${group?.id ?? ''} ${group?.name ?? ''}`)) {
    return icon('ai-quota-brand-gemini');
  }
  return icon(groupIcon(provider, group));
}

function age(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (ms >= DAY) return t('time.daysHours', Math.floor(ms / DAY), Math.floor((ms % DAY) / HOUR));
  if (ms >= HOUR) return t('time.hoursMinutes', Math.floor(ms / HOUR), minutes % 60);
  return t('time.minutes', minutes);
}

function percent(value) {
  return value === undefined ? '—' : `${number.format(value)}%`;
}

function dailySummary(budget) {
  const share = budget?.share ?? DAILY_SHARE;
  const daily = budget ? budget.available / share * 100 : undefined;
  const deficit = budget && Number.isFinite(budget.allowance) && Number.isFinite(budget.spent) ?
    Math.min(0, (budget.allowance - budget.spent) / share * 100) : 0;
  const dailyPart = daily === undefined ? undefined : Math.min(100, daily);
  const extra = deficit < 0 ? deficit : Math.max(0, (daily ?? 0) - 100);
  const extraText = Math.abs(extra) >= 0.05 ? `${extra < 0 ? '−' : '+'}${percent(Math.abs(extra))}` : '';
  return { daily, dailyPart, extra, extraText };
}

function notificationMessage(provider, group, alert) {
  const label = group.name === PROVIDERS[provider] ? group.name : `${PROVIDERS[provider]} · ${group.name}`;
  const detail = alert.type === 'extra' ? t('notification.extra', percent(alert.amount)) :
    alert.amount >= 0.05 ? t('notification.overspent', percent(alert.amount)) : t('notification.exhausted');
  return `${label} · ${detail}`;
}

function windowDetails(window, now) {
  if (!window) return t('common.noData');
  const reset = window.resetAt ? t('quota.resetAtIn', dateTime.format(window.resetAt), age(window.resetAt - now)) :
    t('quota.resetNotProvided');
  return t('quota.remainingWithReset', percent(window.remaining), reset);
}

function isCurrent(group) {
  return group?.freshness === 'live' || group?.freshness === 'manual';
}

function percentLevel(value) {
  if (value === undefined) return 'neutral';
  if (value < 20) return 'red';
  return value <= 50 ? 'yellow' : 'green';
}

function dailyLevel(budget) {
  if (!budget) return 'neutral';
  if (budget.pace === 'slow' || budget.available <= 0) return 'red';
  return budget.available < (budget.share ?? DAILY_SHARE) / 4 ? 'yellow' : 'green';
}

function quotaLevels(group) {
  if (!isCurrent(group)) return { week: 'neutral', day: 'neutral', five: 'neutral' };
  return {
    week: percentLevel(group.weekly?.remaining),
    day: dailyLevel(group.budget),
    five: percentLevel(group.fiveHour?.remaining)
  };
}

function highestQuotaLevel(levels) {
  const values = Object.values(levels);
  return ['red', 'yellow', 'green'].find((level) => values.includes(level));
}

function icon(id) {
  return `$(${id})`;
}

function planIcons(bars) {
  if (!bars) return icon('ai-quota-bar-missing').repeat(7);
  return bars.map((bar) => {
    const steps = Math.round(bar.fraction * 8);
    return icon(`ai-quota-bar-${bar.current ? 'current-' : ''}${steps}`);
  }).join('');
}

function ringIcon(value) {
  if (value === undefined) return icon('ai-quota-ring-missing');
  const step = value === 0 || value === 100 ? value / 5 :
    Math.max(1, Math.min(19, Math.round(value / 5)));
  return icon(`ai-quota-ring-${step}`);
}

module.exports = {
  PROVIDERS, PROVIDER_ICONS, PACE, FRESHNESS, number, dateTime, age, percent, notificationMessage, windowDetails,
  dailySummary, isCurrent, quotaLevels, highestQuotaLevel, icon, planIcons, ringIcon, groupIcon, statusProviderIcons
};
