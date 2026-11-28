'use strict';

let language = 'ru';
try { language = require('vscode').env?.language ?? 'ru'; } catch { /* standalone tests */ }
const russian = /^ru(?:-|$)/i.test(language);
const locale = russian ? 'ru' : 'en';
const translations = {
  'Истекло время ожидания ответа.': 'The request timed out.',
  'Ответ CLI слишком большой.': 'CLI output is too large.',
  'Не удалось связаться с Codex App Server.': 'Could not communicate with Codex App Server.',
  'Не удалось запустить CLI. Проверьте путь и права на запуск.': 'Could not start the CLI. Check its path and permissions.',
  'Codex App Server завершился до получения квот.': 'Codex App Server exited before returning quotas.',
  'Antigravity CLI вернул неизвестный формат квот.': 'Antigravity CLI returned an unknown quota format.',
  'Аккаунт не предоставил недельную или пятичасовую квоту.': 'The account did not provide a weekly or five-hour quota.',
  'Codex App Server не поддерживает инициализацию.': 'Codex App Server does not support initialization.',
  'Codex не вернул квоты. Проверьте вход в аккаунт ChatGPT в Codex.': 'Codex did not return quotas. Check your ChatGPT login in Codex.',
  'Для чтения квот нужен Antigravity CLI версии 1.1.11 или новее.': 'Antigravity CLI version 1.1.11 or later is required.',
  'Проверьте вход в Antigravity CLI под тем же аккаунтом.': 'Check that Antigravity CLI is signed into the same account.',
  'Antigravity CLI не смог получить квоты.': 'Antigravity CLI could not retrieve quotas.',
  'Проверьте абсолютный путь к': 'Check the absolute path to',
  'Не найден': 'Not found:', 'Укажите путь в настройках AI Quotas.': 'Set its path in AI Quotas settings.',
  'в настройках AI Quotas.': 'in AI Quotas settings.',
  'Семь столбцов показывают недельный остаток. Расход идёт слева направо, метка выделяет текущий день.': 'Seven bars show the weekly balance. Usage advances from left to right; the marker indicates today.',
  'Цвет показывает самый срочный из трёх лимитов.': 'The color reflects the most urgent limit.',
  'Для расчёта нужны свежие данные с временем недельного сброса.': 'Fresh data with a weekly reset time is required.',
  'Дата и время сброса по местному времени, ГГГГ-ММ-ДД ЧЧ:ММ. Если время неизвестно, оставьте поле пустым.': 'Local reset date and time, YYYY-MM-DD HH:MM. Leave blank if unknown.',
  'Укажите будущие дату и время в формате ГГГГ-ММ-ДД ЧЧ:ММ.': 'Enter a future date and time in YYYY-MM-DD HH:MM format.',
  'Остаток в процентах. Пустое поле пропускает это окно.': 'Remaining percentage. Leave blank to skip this window.',
  'Сохранённый снимок · ожидаем обновления.': 'Saved snapshot · waiting for an update.',
  'Не удалось сохранить выбор нижней строки.': 'Could not save status bar selection.',
  'Введите остаток хотя бы для одного окна.': 'Enter a remaining amount for at least one window.',
  'Не удалось сохранить ручные данные.': 'Could not save manual data.',
  'Ожидаем данные о квотах.': 'Waiting for quota data.',
  'Ожидаем первое обновление.': 'Waiting for the first update.',
  'Ожидаем свежие квоты': 'Waiting for fresh quota data',
  'Дневной бюджет · нет актуального расчёта': 'Daily budget · no current calculation',
  'Нет актуального расчёта': 'No current calculation',
  'Текущий день цикла заканчивается': 'Current cycle day ends',
  'Показывать в нижней строке': 'Show in status bar',
  'В нижней строке': 'In status bar',
  'в нижней строке': 'in status bar',
  'Дневной план': 'Daily plan', 'Дни цикла': 'Cycle days',
  'Осталось на неделю': 'Weekly remaining', 'Доступно сегодня': 'Available today',
  'Время сброса не предоставлено': 'Reset time not provided', 'Время сброса неизвестно': 'Reset time unknown',
  'Введено вручную · устарело': 'Manual · stale', 'Введено вручную': 'Manual',
  'Устаревшие данные': 'Stale data', 'Автоматически': 'Automatic',
  'Можно увеличить темп': 'Room to increase usage', 'Снизить темп': 'Reduce usage', 'В пределах бюджета': 'Within budget',
  'Ручные квоты Antigravity': 'Manual Antigravity quotas', 'Выберите группу из панели Antigravity': 'Select an Antigravity group',
  'Название группы из панели Antigravity': 'Antigravity group name', 'Добавить группу': 'Add group',
  'Обновить ручные данные': 'Update manual data', 'Удалить ручные данные': 'Delete manual data',
  'Введите до 60 символов.': 'Enter at most 60 characters.', 'Введите число от 0 до 100.': 'Enter a number from 0 to 100.',
  'Обновление квот': 'Refreshing quotas', 'Не удалось обновить квоты.': 'Could not refresh quotas.',
  'Нажмите, чтобы открыть обзор.': 'Click to open the overview.',
  'Потрачено за цикл': 'Spent this cycle', 'из плановых': 'of the planned', 'недельного лимита до': 'weekly limit until', 'недельного лимита': 'weekly limit',
  'Доступно до': 'Available until', 'Дневной бюджет': 'Daily budget', 'Обзор AI Quotas': 'AI Quotas overview',
  'Сброс через': 'Resets in', 'Сброс': 'Reset', 'Осталось': 'Remaining',
  'Показывать': 'Show', 'нет данных': 'no data', 'доступно': 'available', 'Нет данных': 'No data', 'Неделя': 'Week', 'День': 'Day', 'день': 'day',
  'из 7 · доступно': 'of 7 · available', 'из 7 · до': 'of 7 · until', 'из 7': 'of 7',
  'доли столбца': 'of bar', 'текущий': 'current', 'назад': 'ago', 'через': 'in', 'до': 'until',
  'часов': 'hours', 'мин': 'min', ' ч ': ' h ', ' ч': ' h', ' д ': ' d '
};
const patterns = Object.keys(translations).sort((a, b) => b.length - a.length);
function t(value) {
  if (russian || typeof value !== 'string') return value;
  // A single pass avoids translating the output of another replacement.
  return value.replace(new RegExp(patterns.map((s) => {
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return `${/^[А-Яа-яЁё]/.test(s) ? '(?<![А-Яа-яЁё])' : ''}${escaped}${/[А-Яа-яЁё]$/.test(s) ? '(?![А-Яа-яЁё])' : ''}`;
  }).join('|'), 'g'), (s) => translations[s]);
}
module.exports = { t, locale, russian };
