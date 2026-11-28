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

function dailyBudget(weekly, now) {
  if (!weekly?.resetAt || now >= weekly.resetAt || now < weekly.resetAt - WEEK) return undefined;

  const day = 7 - Math.ceil((weekly.resetAt - now) / DAY) + 1;
  const spent = 100 - weekly.remaining;
  const allowance = day * DAILY_SHARE;
  const available = Math.max(0, Math.min(weekly.remaining, allowance - spent));
  // Ignore floating-point differences at an exact budget boundary.
  const pace = allowance - spent <= 1e-9 ? 'slow' :
    day >= 6 && available + 1e-9 >= 2 * DAILY_SHARE ? 'reserve' : 'normal';
  return { day, spent, allowance, available, pace, endsAt: weekly.resetAt - (7 - day) * DAY };
}

// Allocate available quota from the current day onwards. Earlier days have
// elapsed, and the current day's carried-over allowance is kept intact.
function planBars(group) {
  if (!group.weekly || !group.budget) return undefined;
  let remaining = group.weekly.remaining;
  return Array.from({ length: 7 }, (_, index) => {
    const day = index + 1;
    if (day < group.budget.day) return { day, fraction: 0, elapsed: true };
    const amount = Math.min(remaining, day === group.budget.day ? group.budget.available : DAILY_SHARE);
    remaining -= amount;
    return { day, fraction: Math.max(0, Math.min(1, amount / DAILY_SHARE)), current: day === group.budget.day };
  });
}

function isFresh(snapshot, now) {
  const age = now - snapshot?.observedAt;
  return age >= 0 && age < MAX_SNAPSHOT_AGE;
}

function visibleGroups(source, now) {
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
    return { ...group, weekly, fiveHour, budget: canBudget ? dailyBudget(weekly, now) : undefined };
  });
}

function notificationKey(provider, group) {
  const { budget, weekly, freshness } = group;
  if (!budget || (freshness !== 'live' && freshness !== 'manual') || budget.pace === 'normal') return undefined;

  return JSON.stringify([provider, group.id, weekly.resetAt, budget.pace,
    budget.pace === 'slow' ? budget.day : null]);
}

module.exports = { DAY, HOUR, WEEK, DAILY_SHARE, quotaWindow, dailyBudget, planBars, isFresh, visibleGroups, notificationKey };
