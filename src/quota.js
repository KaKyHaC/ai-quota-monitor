'use strict';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const DAILY_SHARE = 100 / 7;
const MAX_SNAPSHOT_AGE = 10 * 60 * 1000;
const MIN_RESET = Date.UTC(2000, 0, 1);

function quotaWindow(remaining, resetAt) {
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 100) return undefined;
  return { remaining, resetAt: Number.isFinite(resetAt) && resetAt >= MIN_RESET ? resetAt : null };
}

function visibleWindow(window, now) {
  return window && (window.resetAt === null || window.resetAt > now) ? window : undefined;
}

function cycleSegments(resetAt, mode = 'calendar') {
  const start = resetAt - WEEK;
  if (mode === 'quotaCycle') return Array.from({ length: 7 }, (_, i) => ({
    start: start + i * DAY, end: start + (i + 1) * DAY, height: 1, offset: 0
  }));
  const segments = [];
  let cursor = start;
  while (cursor < resetAt) {
    const date = new Date(cursor);
    const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    const end = Math.min(next, resetAt);
    const dayLength = next - midnight;
    segments.push({ start: cursor, end, height: (end - cursor) / dayLength,
      offset: (cursor - midnight) / dayLength });
    cursor = end;
  }
  return segments;
}

function dailyBudget(weekly, now, mode = 'calendar') {
  if (!weekly?.resetAt || now >= weekly.resetAt || now < weekly.resetAt - WEEK) return undefined;
  const segments = cycleSegments(weekly.resetAt, mode);
  const index = segments.findIndex((segment) => now < segment.end);
  const day = index + 1;
  const spent = 100 - weekly.remaining;
  const share = (segments[index].end - segments[index].start) / WEEK * 100;
  const allowance = (segments[index].end - (weekly.resetAt - WEEK)) / WEEK * 100;
  const available = Math.max(0, Math.min(weekly.remaining, allowance - spent));
  const pace = allowance - spent <= 1e-9 ? 'slow' :
    segments.length - day <= 1 && available + 1e-9 >= 2 * DAILY_SHARE ? 'reserve' : 'normal';
  return { day, days: segments.length, share, spent, allowance, available, pace, endsAt: segments[index].end, mode };
}

function planBars(group) {
  if (!group.weekly) return undefined;
  const segments = group.weekly.resetAt && group.dayBoundary ? cycleSegments(group.weekly.resetAt, group.dayBoundary) :
    Array.from({ length: 7 }, () => ({ height: 1, offset: 0, end: 0, start: 0 }));
  const spent = 100 - group.weekly.remaining;
  let cumulative = 0;
  return segments.map((segment, index) => {
    const share = group.dayBoundary && group.weekly.resetAt ? (segment.end - segment.start) / WEEK * 100 : DAILY_SHARE;
    cumulative += share;
    return { day: index + 1, fraction: Math.max(0, Math.min(1, (cumulative - spent <= 1e-9 ? 0 : cumulative - spent) / share)),
      height: segment.height, offset: segment.offset, current: index + 1 === group.budget?.day,
      start: group.dayBoundary && group.weekly.resetAt ? segment.start : undefined,
      end: group.dayBoundary && group.weekly.resetAt ? segment.end : undefined };
  });
}

function isFresh(snapshot, now) {
  const age = now - snapshot?.observedAt;
  return age >= 0 && age < MAX_SNAPSHOT_AGE;
}

function visibleGroups(source, now, mode = 'calendar') {
  const { snapshot, manual, error } = source;
  const live = !error && isFresh(snapshot, now);
  const groups = Array.from(snapshot?.groups ?? [], (group) => ({
    ...group,
    observedAt: snapshot.observedAt,
    freshness: live ? 'live' : 'stale'
  }));

  if (!live) {
    for (const entry of manual ?? []) {
      if (!visibleWindow(entry.weekly, now) && !visibleWindow(entry.fiveHour, now)) continue;
      const existing = groups.findIndex((group) => group.id === entry.id);
      const group = { ...entry, freshness: isFresh(entry, now) ? 'manual' : 'manual-stale' };
      if (existing === -1) groups.push(group);
      else if (entry.observedAt >= groups[existing].observedAt) groups[existing] = group;
    }
  }

  return groups.map((group) => {
    const weekly = visibleWindow(group.weekly, now);
    const fiveHour = visibleWindow(group.fiveHour, now);
    const canBudget = group.freshness === 'live' || group.freshness === 'manual';
    return { ...group, weekly, fiveHour, dayBoundary: mode, budget: canBudget ? dailyBudget(weekly, now, mode) : undefined };
  });
}

function notification(provider, group) {
  const { budget, weekly, freshness } = group;
  if (!budget || !weekly?.resetAt || (freshness !== 'live' && freshness !== 'manual')) return undefined;
  const share = budget.share ?? DAILY_SHARE;
  const difference = budget.allowance - budget.spent;
  const type = difference <= 1e-9 ? 'exhausted' : budget.available > share + 1e-9 ? 'extra' : undefined;
  if (!type) return undefined;
  const amount = type === 'extra' ? (budget.available / share - 1) * 100 : Math.max(0, -difference / share * 100);
  return { type, amount, key: JSON.stringify([provider, group.id, weekly.resetAt, type, budget.mode, budget.endsAt]) };
}

function notificationKey(provider, group) { return notification(provider, group)?.key; }

module.exports = { DAY, HOUR, WEEK, DAILY_SHARE, quotaWindow, cycleSegments, dailyBudget, planBars, isFresh, visibleGroups, notification, notificationKey };
