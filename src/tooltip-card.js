'use strict';

const { t, locale } = require('./i18n');
const { planBars } = require('./quota');
const { percent, age, isCurrent, dailySummary } = require('./presentation');

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const clamp = value => Math.max(0, Math.min(100, value));
const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
const dayOfMonth = new Intl.DateTimeFormat(locale, { day: '2-digit' });

function tooltipCard(group, now, kind) {
  const light = kind === 1 || kind === 4;
  const high = kind === 3 || kind === 4;
  const palette = light ? { bg: '#ffffff', fg: '#202124', muted: '#555555', track: '#d9d9d9', border: '#888888', red: '#b42318', yellow: '#906000', green: '#16733a' } :
    { bg: '#202124', fg: '#f1f1f1', muted: '#bbbbbb', track: '#484a50', border: '#777777', red: '#ff6b6b', yellow: '#e6c84a', green: '#66d18c' };
  if (high) palette.border = palette.fg;
  const tone = value => {
    if (!isCurrent(group) || value === undefined) return palette.muted;
    const n = clamp(value), a = n <= 50 ? palette.red : palette.yellow, b = n <= 50 ? palette.yellow : palette.green;
    const f = n <= 50 ? n / 50 : (n - 50) / 50;
    const mix = (i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0');
    return n === 100 ? palette.green : `#${mix(1)}${mix(3)}${mix(5)}`;
  };
  const weekly = group.weekly?.remaining;
  const five = group.fiveHour?.remaining;
  const { daily, dailyPart, extraText } = dailySummary(group.budget);
  const bars = planBars(group);
  const reset = window => !window ? '—' : window.resetAt ? `⏱ ${age(window.resetAt - now)}` : '⏱ —';
  const title = Array.from(group.name ?? '').slice(0, 46).join('');
  const lines = title.length > 26 ? [title.slice(0, 26), title.slice(26)] : [title];
  if (title.length < (group.name ?? '').length) lines[lines.length - 1] += '…';
  const text = (x, y, value, size = 12, color = palette.fg, weight = 400) => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${esc(value)}</text>`;
  const columns = (bars ?? []).map((bar, i) => {
    const x = 22 + i * 25, height = 43 * bar.height, y = 194 - height - (1 - bar.offset - bar.height) * 43;
    const centered = (y, value) => text(x + 6, y, value, 10, bar.current ? palette.fg : palette.muted, bar.current ? 700 : 400).replace('<text ', '<text text-anchor="middle" ');
    return `${bar.start === undefined ? '' : centered(140, [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(weekday.format(bar.start))].slice(0, 2).map(part => part.segment).join(''))}<rect x="${x}" y="${y}" width="12" height="${height}" rx="3" fill="${palette.track}"/><rect x="${x}" y="${y + height * (1 - bar.fraction)}" width="12" height="${height * bar.fraction}" rx="3" fill="${tone(bar.current ? daily : weekly)}"/>${bar.current ? `<rect x="${x}" y="${y - 5}" width="12" height="2" fill="${palette.fg}"/>` : ''}${centered(210, bar.start === undefined ? bar.day : dayOfMonth.format(bar.start))}`;
  }).join('');
  const ring = five === undefined ? '' : `<circle cx="287" cy="174" r="30" fill="none" stroke="${tone(five)}" stroke-width="6" stroke-dasharray="${clamp(five) * 1.88496} 188.496" transform="rotate(-90 287 174)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="270" viewBox="0 0 360 270"><g font-family="system-ui, sans-serif">${lines.map((s, i) => text(20, 24 + i * 16, s, 14, palette.fg, 600)).join('')}${text(20, 73, percent(weekly), 25, tone(weekly), 700)}${text(104, 73, t('quota.weeklyRemaining'), 12, palette.muted)}<rect x="20" y="84" width="320" height="6" rx="3" fill="${palette.track}"/>${weekly === undefined ? '' : `<rect x="20" y="84" width="${3.2 * clamp(weekly)}" height="6" rx="3" fill="${tone(weekly)}"/>`}${text(20, 109, reset(group.weekly), 11, palette.muted)}${columns || text(20, 180, t('cycle.planUnavailable'), 11, palette.muted)}<circle cx="287" cy="174" r="30" fill="none" stroke="${palette.track}" stroke-width="6"/>${ring}${text(287, 179, percent(five), 14, tone(five), 700).replace('<text ', '<text text-anchor="middle" ')}${text(287, 224, t('quota.fiveHours'), 11, palette.muted).replace('<text ', '<text text-anchor="middle" ')}${text(20, 238, group.budget ? `${percent(dailyPart)} ${t('budget.dailyCompact')}${extraText ? ` · ${extraText} ${t('budget.extraCompact')}` : ''}` : t('budget.unavailable'), 12, tone(daily), 600)}${text(287, 247, reset(group.fiveHour), 10, palette.muted).replace('<text ', '<text text-anchor="middle" ')}</g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
module.exports = { tooltipCard };
