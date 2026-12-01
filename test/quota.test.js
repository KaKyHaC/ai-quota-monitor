'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DAY, HOUR, WEEK, quotaWindow, dailyBudget, planBars, visibleGroups, notification, notificationKey } = require('../src/quota');
const { codexGroups, googleGroups, supportsGoogleUsage } = require('../src/providers');

const start = Date.UTC(2026, 10, 28, 9);
const resetAt = start + WEEK;
const weekly = (remaining) => quotaWindow(remaining, resetAt);

test('weekly bars show spending from left to right independently of the current day', () => {
  const bars = (remaining, day) => planBars({ weekly: weekly(remaining), budget: { day } });
  assert.deepEqual(bars(100, 4).map((bar) => bar.fraction), Array(7).fill(1));
  assert.deepEqual(bars(0, 4).map((bar) => bar.fraction), Array(7).fill(0));
  assert.deepEqual(bars(50, 4).map((bar) => Number(bar.fraction.toFixed(6))), [0, 0, 0, 0.5, 1, 1, 1]);
  assert.equal(bars(80, 4)[3].current, true);
  assert.equal(bars(80, 5)[4].current, true);
  assert.ok(planBars({ weekly: quotaWindow(50, null) }).every((bar) => !bar.current));
  assert.equal(planBars({}), undefined);
});

test('unused shares carry over and overspending reduces the next day’s allowance', () => {
  const third = dailyBudget(weekly(80), start + 2 * DAY, 'quotaCycle');
  assert.equal(third.day, 3);
  assert.equal(third.endsAt, start + 3 * DAY);
  assert.equal(third.available.toFixed(1), '22.9');
  assert.equal(dailyBudget(weekly(80), start, 'quotaCycle').pace, 'slow');
  assert.equal(dailyBudget(weekly(80), start + DAY, 'quotaCycle').available.toFixed(1), '8.6');
});

test('exact budget exhaustion, final day reserve and weekly reset', () => {
  assert.equal(dailyBudget(weekly(100 - 100 / 7), start, 'quotaCycle').pace, 'slow');
  assert.equal(dailyBudget(weekly(50), start + 5 * DAY - 1, 'quotaCycle').pace, 'normal');
  assert.equal(dailyBudget(weekly(50), start + 5 * DAY, 'quotaCycle').pace, 'reserve');
  assert.equal(dailyBudget(weekly(20), resetAt - 1, 'quotaCycle').pace, 'normal');
  assert.equal(dailyBudget(weekly(20), resetAt, 'quotaCycle'), undefined);
  assert.equal(dailyBudget(weekly(100), start - 1, 'quotaCycle'), undefined);
  assert.equal(dailyBudget(quotaWindow(100, null), start), undefined);
});

test('expired quota windows, stale snapshots and manual replacement are independent', () => {
  const snapshot = { observedAt: start, groups: [{ id: 'gemini', weekly: weekly(80), fiveHour: quotaWindow(50, start + HOUR) }] };
  const source = { snapshot };
  assert.equal(visibleGroups(source, start)[0].budget.pace, 'slow');
  const stale = visibleGroups({ ...source, error: 'offline' }, start)[0];
  assert.equal(stale.weekly.remaining, 80);
  assert.equal(stale.budget, undefined);
  assert.equal(notificationKey('google', stale), undefined);
  assert.equal(visibleGroups(source, start + HOUR)[0].fiveHour, undefined);
  assert.equal(visibleGroups(source, resetAt)[0].weekly, undefined);
  source.manual = [{ id: 'gemini', weekly: weekly(70), observedAt: start + HOUR }];
  const manual = visibleGroups(source, start + HOUR)[0];
  assert.equal(manual.freshness, 'manual');
  assert.equal(manual.weekly.remaining, 70);
  assert.equal(visibleGroups(source, start + 2 * HOUR)[0].freshness, 'manual-stale');
  source.snapshot = { ...snapshot, observedAt: start + HOUR };
  assert.equal(visibleGroups(source, start + HOUR)[0].weekly.remaining, 80);
});

test('notification deduplication distinguishes daily warnings and extra allowance', () => {
  function key(remaining, day) {
    const group = { id: 'codex', weekly: weekly(remaining), freshness: 'live',
      budget: dailyBudget(weekly(remaining), start + (day - 1) * DAY, 'quotaCycle') };
    return notificationKey('codex', group);
  }
  assert.notEqual(key(10, 1), key(10, 2));
  assert.notEqual(key(50, 6), key(50, 7));
  assert.notEqual(key(50, 6), undefined);
  assert.equal(key(100, 1), undefined);
});

test('Codex identifies windows by duration and accepts single-bucket responses', () => {
  const rateLimits = { limitId: 'codex', primary: { usedPercent: 3, windowDurationMins: 10080, resetsAt: resetAt / 1000 },
    secondary: { usedPercent: 11, windowDurationMins: 300, resetsAt: null } };
  const expected = [{ id: 'codex', name: 'Codex', weekly: weekly(97), fiveHour: quotaWindow(89, null) }];
  assert.deepEqual(codexGroups({ rateLimits }), expected);
  assert.deepEqual(codexGroups({ rateLimits, rateLimitsByLimitId: { codex: rateLimits } }), expected);
  assert.deepEqual(codexGroups({ rateLimits: { primary: { usedPercent: 3, windowDurationMins: 60 } } }), []);
});

test('Antigravity parses each shared group once and treats epoch as an unknown reset', () => {
  const group = { name: 'Gemini Models', description: 'Gemini Flash, Gemini Pro', buckets: [
    { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.4525, reset_time: new Date(resetAt).toISOString() },
    { id: 'gemini-5h', window: '5h', remaining_fraction: 1, reset_time: '1970-01-01T00:00:00Z' }
  ] };
  const payload = { status: 'SUCCESS', command: { name: 'usage', data: { groups: [group] } } };
  assert.deepEqual(googleGroups(payload), [{ id: 'gemini', name: 'Gemini Models', weekly: weekly(45.25), fiveHour: quotaWindow(100, null) }]);
  assert.throws(() => googleGroups({ status: 'SUCCESS', response: 'text only' }), /формат квот/);
  assert.equal(supportsGoogleUsage('1.5.19\n'), true);
  assert.equal(supportsGoogleUsage('1.1.11'), true);
  assert.equal(supportsGoogleUsage('1.1.10'), false);
  assert.equal(supportsGoogleUsage('unknown'), false);
});

test('freshness and expiration boundaries prevent stale budget notifications', () => {
  const snapshot = { observedAt: start, groups: [{ id: 'x', weekly: weekly(80), fiveHour: quotaWindow(50, start + HOUR) }] };
  assert.equal(visibleGroups({ snapshot }, start + 10 * 60 * 1000 - 1)[0].freshness, 'live');
  const stale = visibleGroups({ snapshot }, start + 10 * 60 * 1000)[0];
  assert.equal(stale.freshness, 'stale');
  assert.equal(stale.budget, undefined);
  assert.equal(notificationKey('codex', stale), undefined);
  const expired = visibleGroups({ snapshot }, resetAt)[0];
  assert.equal(expired.weekly, undefined);
  assert.equal(expired.fiveHour, undefined);
  assert.equal(expired.budget, undefined);
});

test('manual quota can replace stale data but not a newer live response', () => {
  const original = { id: 'x', name: 'Model', weekly: weekly(80) };
  const manual = { ...original, weekly: weekly(60), observedAt: start + HOUR };
  const source = { snapshot: { observedAt: start, groups: [original] }, manual: [manual], error: 'signed out' };
  const replacement = visibleGroups(source, start + HOUR)[0];
  assert.equal(replacement.freshness, 'manual');
  assert.equal(replacement.weekly.remaining, 60);
  source.snapshot.observedAt = start + HOUR + 1;
  source.error = undefined;
  const live = visibleGroups(source, start + HOUR + 1)[0];
  assert.equal(live.freshness, 'live');
  assert.equal(live.weekly.remaining, 80);
});

test('calendar days split the cycle at local midnight and allocate partial shares', () => {
  const localStart = new Date(2026, 0, 5, 12).getTime();
  const reset = localStart + WEEK;
  const weeklyLimit = quotaWindow(100, reset);
  const midnight = new Date(2026, 0, 6).getTime();
  const first = dailyBudget(weeklyLimit, localStart);
  assert.equal(first.day, 1);
  assert.equal(first.days, 8);
  assert.equal(first.endsAt, midnight);
  assert.ok(Math.abs(first.allowance - 50 / 7) < 1e-9);
  assert.equal(dailyBudget(weeklyLimit, midnight - 1).day, 1);
  assert.equal(dailyBudget(weeklyLimit, midnight).day, 2);
  assert.equal(dailyBudget(weeklyLimit, reset - 1).day, 8);
  const bars = planBars({ weekly: weeklyLimit, budget: first, dayBoundary: 'calendar' });
  assert.equal(bars.length, 8);
  assert.equal(bars[0].height, 0.5);
  assert.equal(bars[0].offset, 0.5);
  assert.equal(bars[7].height, 0.5);
  assert.equal(bars[7].offset, 0);
  assert.equal(dailyBudget(weeklyLimit, reset), undefined);
  assert.equal(dailyBudget(quotaWindow(100, new Date(2026, 0, 12).getTime()), localStart).days, 7);
});

test('calendar segments preserve the weekly budget across clock changes', () => {
  const { execFileSync } = require('node:child_process');
  const script = `
    const assert = require('node:assert/strict');
    const { cycleSegments, WEEK, HOUR, dailyBudget, quotaWindow } = require('./src/quota');
    for (const start of [new Date(2026, 2, 23, 12).getTime(), new Date(2026, 9, 19, 12).getTime()]) {
      const end = start + WEEK;
      const segments = cycleSegments(end);
      assert.equal(segments.reduce((sum, x) => sum + x.end - x.start, 0), WEEK);
      assert.ok(segments.some(x => x.end - x.start === 23 * HOUR || x.end - x.start === 25 * HOUR));
      assert.equal(dailyBudget(quotaWindow(100, end), end - 1).allowance, 100);
      for (let i = 1; i < segments.length; i++) {
        assert.equal(dailyBudget(quotaWindow(100, end), segments[i].start).day, i + 1);
      }
    }`;
  execFileSync(process.execPath, ['-e', script], { cwd: require('node:path').join(__dirname, '..'), env: { ...process.env, TZ: 'Europe/Kyiv' } });
});

test('both modes allocate budgets at their own day boundaries and preserve carryover', () => {
  const cycleStart = new Date(2026, 0, 5, 12).getTime();
  const reset = cycleStart + WEEK;
  const midnight = new Date(2026, 0, 6).getTime();
  const remaining = quotaWindow(90, reset);
  const calendarBefore = dailyBudget(remaining, midnight - 1, 'calendar');
  const calendarAfter = dailyBudget(remaining, midnight, 'calendar');
  const cycleAtMidnight = dailyBudget(remaining, midnight, 'quotaCycle');
  assert.equal(calendarBefore.day, 1);
  assert.equal(calendarBefore.pace, 'slow');
  assert.equal(calendarAfter.day, 2);
  assert.ok(Math.abs(calendarAfter.available - (150 / 7 - 10)) < 1e-9);
  assert.equal(cycleAtMidnight.day, 1);
  assert.equal(cycleAtMidnight.pace, 'normal');
  assert.equal(dailyBudget(remaining, cycleStart + DAY - 1, 'quotaCycle').day, 1);
  assert.equal(dailyBudget(remaining, cycleStart + DAY, 'quotaCycle').day, 2);
  for (const mode of ['calendar', 'quotaCycle']) {
    assert.equal(dailyBudget(remaining, reset, mode), undefined);
    const last = dailyBudget(remaining, reset - 1, mode);
    assert.equal(last.day, last.days);
    assert.equal(last.endsAt, reset);
    assert.equal(last.allowance, 100);
    assert.equal(last.available, 90);
  }
});

test('notification keys track day boundaries in each mode', () => {
  const cycleStart = new Date(2026, 0, 5, 12).getTime();
  const midnight = new Date(2026, 0, 6).getTime();
  const weeklyLimit = quotaWindow(0, cycleStart + WEEK);
  const key = (mode, time) => notificationKey('codex', { id: 'codex', freshness: 'live', weekly: weeklyLimit,
    budget: dailyBudget(weeklyLimit, time, mode) });
  assert.notEqual(key('calendar', midnight - 1), key('calendar', midnight));
  assert.equal(key('quotaCycle', midnight - 1), key('quotaCycle', midnight));
  assert.notEqual(key('quotaCycle', cycleStart + DAY - 1), key('quotaCycle', cycleStart + DAY));
  assert.notEqual(key('calendar', midnight), key('quotaCycle', midnight));
});


test('notifications distinguish exhausted and extra boundaries and freshness', () => {
  const base = { id: 'codex', weekly: weekly(80), freshness: 'live',
    budget: { allowance: 30, spent: 30, available: 0, mode: 'quotaCycle', endsAt: resetAt } };
  const alert = (changes = {}, group = {}) => notification('codex', { ...base, ...group, budget: { ...base.budget, ...changes } });
  assert.equal(alert().type, 'exhausted');
  assert.equal(alert({ spent: 30 + 100 / 7 * 0.3 }).amount.toFixed(1), '30.0');
  assert.equal(alert({ spent: 29, available: 1 }), undefined);
  assert.equal(alert({ spent: 0, available: 100 / 7 }), undefined);
  const extra = alert({ spent: 0, available: 150 / 7 });
  assert.equal(extra.type, 'extra');
  assert.equal(extra.amount.toFixed(1), '50.0');
  assert.notEqual(extra.key, alert().key);
  assert.equal(alert({}, { freshness: 'stale' }), undefined);
  assert.equal(alert({}, { freshness: 'manual' }).type, 'exhausted');
  assert.notEqual(alert({}, { id: 'other' }).key, alert().key);

  const partial = { id: 'codex', weekly: weekly(100), freshness: 'live',
    budget: { share: 50 / 7, allowance: 50 / 7, spent: 0, available: 50 / 7, mode: 'calendar', endsAt: resetAt } };
  assert.equal(notification('codex', partial), undefined);
  assert.equal(notification('codex', { ...partial, budget: { ...partial.budget, available: 75 / 7 } }).amount.toFixed(1), '50.0');
  assert.equal(notification('codex', { ...partial, budget: { ...partial.budget, available: 0, spent: 75 / 7 } }).amount.toFixed(1), '50.0');
});
