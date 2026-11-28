# AI Quotas


AI Quotas shows Codex and Antigravity quota groups, five-hour and weekly balances, and a suggested daily budget in the sidebar and status bar. The daily budget is an estimate, not an additional provider limit. The budget carries forward unused shares and accounts for overspending.

The extension automatically detects the supported CLIs and hides unavailable providers. Use the **Codex Mode** and **Google Mode** settings to turn a provider off or show its errors even when the CLI is missing. A detected CLI does not guarantee that it is signed in or provides quota data. Antigravity groups can also be entered manually using **AI Quotas: Enter Antigravity quotas manually**. These are quota groups returned by the provider, not evidence that a particular model was used.

Codex requires a signed-in Codex CLI. Antigravity requires `agy` 1.1.11 or later signed into the same Google account as the IDE. Set **Codex Path** or **Agy Path** to an absolute executable path if automatic detection fails. Snapshots and notification state are stored in the local IDE profile. Quotas refresh every five minutes while the window is active.

The interface language can be selected in **AI Quotas: Language** (automatic, Russian or English). Reload the window to apply changes. In automatic mode it follows the IDE language. Command titles and settings descriptions follow the IDE language. macOS, Linux and Windows paths are supported; platform compatibility still requires testing on each platform.

## Build / Сборка

```sh
npm test
npx @vscode/vsce package --allow-missing-repository
```

Install the resulting VSIX using **Extensions: Install from VSIX…**. If editing the indicator icons, install Python `fonttools` and run `python3 scripts/build-icons.py`.


[Русский](#ai-quotas-для-antigravity-ide)

# AI Quotas для Antigravity IDE

Откройте **AI Quotas** в боковой панели или нажмите на иконку терминала **Codex** либо звезду **Gemini** в нижней строке. Обзор показывает недельный остаток, дневной план и остаток на пять часов. Название группы, сроки сброса и свежесть данных доступны в подсказке нижнего индикатора. Раздел «Квоты и дневной бюджет» показывает подробности по всем группам.

В карточке указано время до сброса недельного и пятичасового окна. Флажок «В строке» управляет отображением конкретной группы в нижней строке. Выбор сохраняется между перезапусками.

Семь столбцов делят недельную квоту на равные части. Расход опустошает их слева направо, а метка показывает текущий день цикла. Число рядом с надписью «День» показывает доступный бюджет относительно одной дневной доли недельной квоты. Накопленный запас может превышать 100%. Кольцо и число показывают остаток пятичасовой квоты. В обзоре каждый показатель имеет свой цвет. Зелёный означает достаточный запас, жёлтый — низкий остаток, красный — исчерпанный дневной бюджет или остаток ниже 20% в недельном либо пятичасовом окне. Нижний индикатор принимает цвет самого срочного показателя. Устаревшие значения отображаются нейтральным цветом.

Дневной план начинается со сброса недельной квоты. Каждый день к суммарному бюджету прибавляется 100 ÷ 7 процентного пункта. Запас переходит на следующий день, а перерасход уменьшает доступный остаток. Это ориентир внутри AI Quotas. Лимиты поставщика продолжают действовать по своим правилам.

Обновление запускается в активном окне каждые 5 минут. Кнопка обновления находится в заголовке панели. Для ввода квот Google вручную используйте команду **AI Quotas: Ввести квоты Antigravity вручную**. Снимки и состояние уведомлений хранятся в локальном профиле IDE. Уведомления выключаются в настройках **AI Quotas**.

Для Codex требуется вход в аккаунт ChatGPT через Codex. Для квот Antigravity нужен `agy` 1.1.11 или новее с доступом к тому же аккаунту Google, что и в IDE. Настройки **Codex Path** и **Agy Path** позволяют указать абсолютные пути к CLI. Время сброса отображается в локальном часовом поясе устройства.

## Сборка

```sh
npm test
npx @vscode/vsce package --allow-missing-repository
```

Шрифт индикаторов уже включён в исходники. Если меняете форму иконок, установите Python-пакет `fonttools` и запустите `python3 scripts/build-icons.py`.

В Antigravity IDE выберите **Extensions: Install from VSIX…** и откройте собранный файл. При запросе IDE перезагрузите окно.

## Поддерживаемые агенты и системы

Расширение автоматически ищет Codex CLI и Antigravity CLI и скрывает отсутствующие источники. В настройках **Codex Mode** и **Google Mode** можно отключить источник или всегда показывать ошибки. Наличие CLI не гарантирует, что выполнен вход или доступны квоты. Группы отражают ответ провайдера, а не факт использования отдельной модели. Ручной ввод Antigravity доступен даже без CLI.

Язык интерфейса можно выбрать в настройке **AI Quotas: Language**: автоматически, русский или английский. Для применения перезагрузите окно. Названия команд и описания настроек зависят от языка IDE. Предусмотрены пути macOS, Linux и Windows; фактическую совместимость необходимо проверить на каждой платформе.

## Adding a language / Добавление языка

Runtime messages use keys in `src/locales/en.json` and `src/locales/ru.json`. To add a language, create a catalog with the same keys and placeholders, register it in `src/i18n.js`, and add a corresponding `package.nls.<language>.json` for extension metadata. Unsupported languages fall back to English. Run `npm test` to check catalog keys and placeholders.

Для нового языка создайте словарь с теми же ключами и параметрами, зарегистрируйте его в `src/i18n.js` и добавьте `package.nls.<язык>.json` для метаданных расширения. Для неподдерживаемых языков используется английский. Команда `npm test` проверяет ключи и параметры словарей.
