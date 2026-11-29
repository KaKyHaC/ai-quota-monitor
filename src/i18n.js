'use strict';

// Register each supported language here. English is the fallback catalog.
const catalogs = {
  en: require('./locales/en.json'),
  ru: require('./locales/ru.json'),
  cs: require('./locales/cs.json'),
  fr: require('./locales/fr.json'),
  hu: require('./locales/hu.json'),
  de: require('./locales/de.json'),
  es: require('./locales/es.json'),
  it: require('./locales/it.json'),
  ja: require('./locales/ja.json'),
  ko: require('./locales/ko.json'),
  pl: require('./locales/pl.json'),
  tr: require('./locales/tr.json'),
  'pt-br': require('./locales/pt-br.json'),
  'zh-cn': require('./locales/zh-cn.json'),
  'zh-tw': require('./locales/zh-tw.json')
};
let language = 'ru';
try {
  const vscode = require('vscode');
  const setting = vscode.workspace?.getConfiguration('aiQuotaMonitor').get('language', 'auto') ?? 'auto';
  language = setting === 'auto' ? (vscode.env?.language ?? 'en') : setting;
} catch { /* standalone tests */ }
// Prefer an exact regional catalog, then progressively fall back to the base
// language. This keeps variants such as zh-CN and zh-TW distinct.
const parts = language.toLowerCase().replace(/_/g, '-').split('-');
let locale = parts[0] === 'zh' && parts.some(part => part === 'hant' || part === 'tw' || part === 'hk' || part === 'mo') ? 'zh-tw' :
  parts[0] === 'zh' && parts.some(part => part === 'hans' || part === 'cn' || part === 'sg') ? 'zh-cn' : undefined;
while (parts.length && !locale) {
  const candidate = parts.join('-');
  if (Object.hasOwn(catalogs, candidate)) locale = candidate;
  parts.pop();
}
locale ??= 'en';

function t(key, ...args) {
  const template = catalogs[locale][key] ?? catalogs.en[key] ?? key;
  return template.replace(/\{(\d+)\}/g, (match, index) => index < args.length ? String(args[index]) : match);
}
module.exports = { t, locale };
