'use strict';

// Register each supported language here. English is the fallback catalog.
const catalogs = {
  en: require('./locales/en.json'),
  ru: require('./locales/ru.json')
};
let language = 'ru';
try {
  const vscode = require('vscode');
  const setting = vscode.workspace?.getConfiguration('aiQuotaMonitor').get('language', 'auto') ?? 'auto';
  language = setting === 'auto' ? (vscode.env?.language ?? 'en') : setting;
} catch { /* standalone tests */ }
const requestedLanguage = language.toLowerCase().split('-')[0];
const locale = Object.hasOwn(catalogs, requestedLanguage) ? requestedLanguage : 'en';

function t(key, ...args) {
  const template = catalogs[locale][key] ?? catalogs.en[key] ?? key;
  return template.replace(/\{(\d+)\}/g, (match, index) => index < args.length ? String(args[index]) : match);
}
module.exports = { t, locale };
