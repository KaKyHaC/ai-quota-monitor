'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { chartHtml } = require('../src/chart');
const { DAY, dailyBudget } = require('../src/quota');
const { locale } = require('../src/i18n');
const { tooltipCard } = require('../src/tooltip-card');

function render(mode, resetAt, now) {
  const weekly = { remaining: 70, resetAt };
  const group = { id: 'codex', name: 'Codex', weekly, dayBoundary: mode,
    budget: dailyBudget(weekly, now, mode), freshness: 'live', observedAt: now };
  return chartHtml([['codex', group, false]], { stylesheet: '', cspSource: '', now });
}

for (const mode of ['calendar', 'quotaCycle']) {
  test(`${mode} bars show localized dates and interval boundaries`, () => {
    const start = new Date(2025, 11, 29, 18).getTime();
    const now = start + DAY;
    const html = render(mode, start + 7 * DAY, now);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(start);
    const compactWeekday = [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(weekday)].slice(0, 2).map(part => part.segment).join('');
    const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });
    assert.ok(html.includes(`class="bar-weekday" aria-hidden="true">${compactWeekday}</span>`));
    assert.match(html, /aria-hidden="true">29<\/span>/);
    assert.match(html, /aria-hidden="true">01<\/span>/);
    assert.ok(html.includes(`${dateTime.format(start)} – ${dateTime.format(mode === 'calendar' ? new Date(2025, 11, 30).getTime() : start + DAY)}`));
    assert.equal((html.match(/class="column current"/g) || []).length, 1);
    const weekly = { remaining: 70, resetAt: start + 7 * DAY };
    const group = { name: 'Codex', weekly, dayBoundary: mode, budget: dailyBudget(weekly, now, mode), freshness: 'live' };
    const svg = Buffer.from(tooltipCard(group, now, 2).split(',')[1], 'base64').toString();
    assert.ok(svg.includes(`>${weekday}</text>`));
    assert.ok(svg.includes('>29</text>'));
    assert.ok(svg.includes('>01</text>'));
    assert.match(html, new RegExp(`--day-count:${mode === 'calendar' ? 8 : 7}`));
  });
}

test('unknown reset retains numbered bars without a current marker', () => {
  const html = render('calendar', null, Date.now());
  assert.match(html, /aria-hidden="true">1<\/span>/);
  assert.match(html, /aria-hidden="true">7<\/span>/);
  assert.doesNotMatch(html, /class="column current"/);
  assert.equal((html.match(/class="bar-weekday" aria-hidden="true"><\/span>/g) || []).length, 7);
});
