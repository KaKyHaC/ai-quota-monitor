'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DAILY_SHARE, DAY, HOUR, WEEK, dailyBudget, planBars, quotaWindow } = require('../src/quota');
const { quotaLevels, highestQuotaLevel, planIcons, ringIcon, PROVIDER_ICONS, statusProviderIcons } = require('../src/presentation');
const { chartHtml } = require('../src/chart');
const { contributes: { icons } } = require('../package.json');

test('quota colors are independent and reserve the status bar color for the highest severity', () => {
  const group = {
    freshness: 'manual',
    weekly: { remaining: 50 },
    fiveHour: { remaining: 19.9 },
    budget: { available: DAILY_SHARE / 4 }
  };
  assert.deepEqual(quotaLevels(group), { week: 'yellow', day: 'green', five: 'red' });
  assert.equal(highestQuotaLevel(quotaLevels(group)), 'red');

  group.weekly.remaining = 50.1;
  group.fiveHour.remaining = 20;
  group.budget.available = DAILY_SHARE / 4 - .1;
  assert.deepEqual(quotaLevels(group), { week: 'green', day: 'yellow', five: 'yellow' });
  group.budget.available = 0;
  assert.equal(quotaLevels(group).day, 'red');
  assert.equal(quotaLevels({ freshness: 'live' }).week, 'neutral');
  assert.deepEqual(quotaLevels({ ...group, freshness: 'stale' }), { week: 'neutral', day: 'neutral', five: 'neutral' });
});

test('status charts resolve icons for spent, current and unavailable values', () => {
  const now = Date.UTC(2026, 10, 28);
  const weekly = quotaWindow(80, now + WEEK);
  const parts = planIcons(planBars({ weekly, budget: dailyBudget(weekly, now + DAY) }));
  assert.ok(parts.startsWith('$(ai-quota-bar-0)$(ai-quota-bar-current-5)'));
  assert.equal(parts.match(/\$\(/g).length, 7);
  const missing = planIcons(undefined);
  assert.equal(missing, '$(ai-quota-bar-missing)'.repeat(7));
  assert.equal(ringIcon(0), '$(ai-quota-ring-0)');
  assert.equal(ringIcon(100), '$(ai-quota-ring-20)');
  assert.notEqual(ringIcon(0.1), ringIcon(0));
  assert.notEqual(ringIcon(99.9), ringIcon(100));

  const circleIcons = [undefined, ...Array.from({ length: 21 }, (_, step) => step * 5)].map(ringIcon);
  const statusIcons = [parts, missing, ...circleIcons].join('').matchAll(/\$\(([^)]+)\)/g);
  for (const [, id] of statusIcons) assert.ok(icons[id], id);
  for (const id of Object.values(PROVIDER_ICONS)) assert.ok(icons[id], id);
});

test('status bars use the full height for partial calendar days while preserving their balance', () => {
  const bars = [
    { fraction: 1, height: 0.2 },
    ...Array.from({ length: 6 }, () => ({ fraction: 0, height: 1 })),
    { fraction: 0.5, height: 0.3, current: true }
  ];
  const result = planIcons(bars);
  assert.ok(result.startsWith('$(ai-quota-bar-8)'));
  assert.ok(result.endsWith('$(ai-quota-bar-current-4)'));
  assert.equal((result.match(/\$\(/g) ?? []).length, 8);
});

test('webview preserves exact arc values and distinguishes empty, full and unavailable circles', () => {
  const observedAt = Date.UTC(2026, 10, 28);
  const webview = { stylesheet: '/chart.css', cspSource: 'https://example.test' };
  const render = (remaining) => chartHtml([['google', {
    name: 'Gemini <Test>', freshness: 'live', observedAt, fiveHour: quotaWindow(remaining, observedAt + HOUR)
  }]], webview);

  const partial = render(37.6);
  assert.match(partial, /aria-valuenow="37\.6"/);
  assert.match(partial, /stroke-dasharray="37\.6 100"/);
  assert.match(partial, /Gemini &lt;Test&gt;/);
  assert.match(render(0), /aria-valuenow="0"/);
  assert.doesNotMatch(render(0), /class="ring-fill"/);
  assert.match(render(100), /class="ring-fill"/);
  assert.doesNotMatch(render(100), /stroke-dasharray/);
  assert.match(render(undefined), /class="ring-track missing"/);
  assert.doesNotMatch(render(undefined), /class="ring-fill"/);
});

test('unknown reset times use a compact indicator with an accessible explanation', () => {
  const now = Date.now();
  const html = chartHtml([['codex', { name: 'Codex', freshness: 'live', observedAt: now,
    weekly: quotaWindow(50, null), fiveHour: quotaWindow(100, null) }]],
  { stylesheet: '/chart.css', cspSource: 'https://example.test', now });
  const explanation = require('../src/i18n').t('quota.resetUnknown');
  assert.equal((html.match(/⏱ —/g) ?? []).length, 2);
  assert.equal(html.split(`title="${explanation}" aria-label="${explanation}"`).length - 1, 2);
});

test('cards distinguish shared models and display daily allowance as a fraction of one daily share', () => {
  const observedAt = Date.UTC(2026, 10, 28);
  const group = { name: 'Claude and GPT models', freshness: 'live', observedAt,
    weekly: quotaWindow(80, observedAt + WEEK),
    budget: { day: 2, available: 9.3, endsAt: observedAt + DAY } };
  const render = (value) => chartHtml([['google', { ...group, budget: { ...group.budget, available: value } }]],
    { stylesheet: '/chart.css', cspSource: 'https://example.test' });
  const html = render(9.3);
  const sharedCode = icons['ai-quota-shared-models'].default.fontCharacter.slice(1);
  assert.ok(html.includes(`&#x${sharedCode};`));
  assert.match(html, />65,1%<\/strong>/);
  assert.match(render(DAILY_SHARE * 2), />100%<\/strong>/);
  assert.match(render(DAILY_SHARE * 2), /daily-extra positive[^>]*>\+100%/);
  assert.match(render(DAILY_SHARE * 2), /class="daily-separator"/);
  assert.match(render(DAILY_SHARE * 2), /class="metric-label extra-label">запас/);
  assert.match(render(DAILY_SHARE * 2), /aria-label="Дневная норма: 100%\. Дополнительно: \+100%\./);
  assert.doesNotMatch(render(DAILY_SHARE), /daily-extra/);
  const deficit = chartHtml([['google', { ...group, budget: { ...group.budget, available: 0, allowance: 10, spent: 10 + DAILY_SHARE * 0.3 } }]], { stylesheet: '', cspSource: '' });
  assert.match(deficit, /daily-extra negative[^>]*>−30%/);
  const stale = chartHtml([['google', { ...group, freshness: 'stale', budget: { ...group.budget, available: DAILY_SHARE * 1.5 } }]], { stylesheet: '', cspSource: '' });
  assert.match(stale, /daily-extra neutral[^>]*>\+50%/);
  assert.match(render(0), />0%<\/strong>/);
  const gemini = chartHtml([['google', { ...group, name: 'Gemini Models' }]],
    { stylesheet: '/chart.css', cspSource: 'https://example.test' });
  assert.ok(gemini.includes(`&#x${icons['ai-quota-gemini'].default.fontCharacter.slice(1)};`));
});

test('cards show both reset countdowns and individual checkbox state', () => {
  const now = Date.UTC(2026, 10, 28);
  const group = { id: 'group"one', name: 'Models', freshness: 'live', observedAt: now,
    weekly: quotaWindow(80, now + 2 * DAY + 3 * HOUR),
    fiveHour: quotaWindow(60, now + 2 * HOUR) };
  const options = { stylesheet: '/chart.css', script: '/chart.js', cspSource: 'https://example.test', now };
  const html = chartHtml([['google', group, true]], options);
  const text = html.replace(/<[^>]*>/g, '').replace(/\u00a0/g, ' ');
  assert.match(text, /⏱ 2 д 3 ч/);
  assert.match(text, /⏱ 2 ч 0 мин/);
  assert.match(html, /aria-label="Сброс через 2 ч 0 мин"/);
  assert.match(html, /data-group="group&quot;one" checked/);
  assert.match(html, /<script src="\/chart.js"><\/script>/);
  const missing = chartHtml([['google', { ...group, weekly: quotaWindow(80, null), fiveHour: undefined }, false]], options);
  assert.match(missing, /Время сброса неизвестно/);
  assert.match(missing, /Нет данных/);
  assert.doesNotMatch(missing, /data-group="group&quot;one" checked/);
});

test('cards use available local brand images and fall back when an image is missing', () => {
  const group = (id, name) => ({ id, name, freshness: 'live', observedAt: Date.now() });
  const options = { stylesheet: '/chart.css', cspSource: 'https://example.test', brandIcons: {
    codex: 'https://example.test/codex.svg', openai: 'https://example.test/openai.svg', gemini: 'https://example.test/gemini.svg', claude: 'https://example.test/claude.svg'
  } };
  const html = chartHtml([
    ['codex', group('codex', 'Codex'), false],
    ['google', group('gemini', 'Gemini Models'), false],
    ['google', group('shared', 'Claude and GPT models'), false]
  ], options);
  assert.equal((html.match(/provider-brand-codex/g) ?? []).length, 1);
  assert.equal((html.match(/provider-brand-openai/g) ?? []).length, 1);
  assert.equal((html.match(/provider-brand-gemini/g) ?? []).length, 1);
  assert.equal((html.match(/provider-brand-claude/g) ?? []).length, 1);
  assert.match(html, /img-src https:\/\/example\.test/);
  const fallback = chartHtml([['google', group('shared', 'Claude and GPT models'), false]],
    { ...options, brandIcons: { codex: options.brandIcons.codex } });
  assert.doesNotMatch(fallback, /<img class="provider-brand/);
  assert.ok(fallback.includes(`&#x${icons['ai-quota-shared-models'].default.fontCharacter.slice(1)};`));
});


test('status bar uses the corresponding brand glyphs', () => {
  assert.equal(statusProviderIcons('codex', { name: 'Codex' }), '$(ai-quota-brand-codex)');
  assert.equal(statusProviderIcons('google', { id: 'gemini', name: 'Gemini Models' }), '$(ai-quota-brand-gemini)');
  assert.equal(statusProviderIcons('google', { name: 'Claude and GPT models' }),
    '$(ai-quota-brand-claude)$(ai-quota-brand-openai)');
  for (const name of ['codex', 'gemini', 'claude', 'openai']) {
    assert.ok(icons[`ai-quota-brand-${name}`]);
  }
});


test('calendar cards display partial first and last days and quota-cycle cards have seven full days', () => {
  const start = new Date(2026, 0, 5, 12).getTime();
  const weekly = quotaWindow(100, start + WEEK);
  const options = { stylesheet: '/chart.css', cspSource: 'https://example.test', now: start };
  const render = (mode) => chartHtml([['codex', { name: 'Codex', freshness: 'live', observedAt: start,
    weekly, dayBoundary: mode, budget: dailyBudget(weekly, start, mode) }]], options);
  const calendar = render('calendar');
  const { locale } = require('../src/i18n');
  const resetTime = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(weekly.resetAt);
  const dayMeta = calendar.match(/<span class="day-meta"[^>]*>.*?<\/span>/)?.[0];
  assert.ok(dayMeta.includes(resetTime), 'day label shows the weekly reset time');
  assert.match(calendar, /--day-count:8/);
  assert.match(calendar, /style="height:50%; bottom:0%"/);
  assert.match(calendar, /style="height:50%; bottom:50%"/);
  assert.match(calendar, /class="daily-primary"[^>]*><strong[^>]*>100%<\/strong>/);
  assert.doesNotMatch(calendar, /daily-extra/);
  assert.equal((calendar.match(/class="column(?: current)?"/g) ?? []).length, 8);
  const cycle = render('quotaCycle');
  assert.match(cycle, /--day-count:7/);
  assert.equal((cycle.match(/style="height:100%; bottom:0%"/g) ?? []).length, 7);
});

test('notification messages are compact and identify the quota group', () => {
  const { notificationMessage } = require('../src/presentation');
  assert.equal(notificationMessage('codex', { name: 'Codex' }, { type: 'exhausted', amount: 0 }), 'Codex · Дневная норма исчерпана');
  assert.equal(notificationMessage('codex', { name: 'Codex' }, { type: 'exhausted', amount: 30.5 }), 'Codex · Перерасход −30,5%');
  assert.equal(notificationMessage('google', { name: 'Gemini Models' }, { type: 'extra', amount: 50 }), 'Antigravity · Gemini Models · Запас +50%');
});
