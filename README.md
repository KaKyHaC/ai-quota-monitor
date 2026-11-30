# AI Quotas: Codex & Antigravity

**Know your limits. Make your AI quota last.**

Track Codex and Antigravity quotas in your editor: see what remains this week, check your five-hour limit, and plan how much to use today.

AI Quotas carries unused daily allowance forward and highlights overspending, so you can pace usage until the weekly reset. Built for Antigravity IDE, with an interface available in 15 languages.

<img src="media/screenshots/codex-quota.png" alt="Codex sidebar card showing 74% weekly quota, 61.2% daily allowance and 83% five-hour quota remaining" width="420">

*Weekly balance, daily planning bars and five-hour quota in one compact card. Pin a group to the status bar or refresh it from the card header.*

## What you can track

- **Weekly and five-hour balances** with reset countdowns for the quota windows your providers return.
- **A daily usage budget** that accounts for unused allowance and overspending.
- **Status bar indicators** for the groups you pin, with quota details on hover.
- **Freshness indicators** for automatic, manual and stale readings.
- **Notifications** when your daily budget runs out or extra allowance becomes available.

Codex and Antigravity are detected through their local CLIs. Unavailable sources are hidden in automatic mode. You can also enter Antigravity quotas manually.

## Get started

1. Install AI Quotas. For a downloaded VSIX, run **Extensions: Install from VSIX…** and select the file.
2. Sign in to the CLI for each provider you want to monitor:
   - **Codex:** use a Codex CLI signed in with your ChatGPT account. AI Quotas looks for the CLI bundled with the OpenAI extension, then searches `PATH`.
   - **Antigravity:** use `agy` version **1.1.11 or later**, signed in to the same Google account as your IDE. AI Quotas searches `~/.gemini/bin/agy`, then `PATH`.
3. Open **AI Quotas** in the activity bar. If a CLI is not found, set its absolute path in the extension settings.
4. Click the pin in a card’s header to show or hide that group in the status bar.

Quotas refresh every five minutes while the IDE window is active. Click the refresh indicator in a card header or use **AI Quotas: Refresh quotas** for an immediate refresh.

## Read the indicators

### Weekly balance

The percentage and horizontal bar show the remaining weekly quota. Columns divide that quota into daily shares. Usage empties the columns from left to right; a marker identifies the current day of the weekly cycle.

By default, days follow local calendar dates and change at midnight. A weekly cycle that starts or ends during a day has partial first and last bars, so it can span eight bars. Their shares are proportional to their duration. The **Day Boundary** setting can instead use seven 24-hour days aligned with the weekly quota reset. Changes apply immediately.

### Available today

The daily budget helps you pace usage until the weekly reset. It is a planning estimate; your provider’s actual rate limits still apply.

AI Quotas starts its daily plan at the provider's weekly reset. Each day adds a share of the weekly quota to the cumulative allowance, proportional to the time in that day within the cycle. Unused allowance carries forward; earlier overspending reduces what is available later.

The sidebar expresses the daily budget relative to one daily share. It shows the daily amount from 0% to 100% and any extra separately: **100% daily +50%** means one and a half daily shares are available, while **0% daily −30%** means the estimated budget has been overspent by 30% of a daily share. A zero budget can occur even when the provider still reports remaining quota. The visual status bar tooltip shows the same daily and extra values.

<img src="media/screenshots/gemini-quota.png" alt="Gemini card showing 24.8% weekly quota remaining but an exhausted daily budget with minus 76.4% extra" width="420">

*Weekly quota can remain while today’s planned allowance is exhausted. Here, −76.4% extra indicates overspending equal to 76.4% of one daily share.*

When notifications are enabled, AI Quotas reports an exhausted daily budget or positive extra once per group and alert type per budget day. Existing conditions are checked after fresh data is available, including after the IDE starts.

The calculation needs fresh weekly data and a known weekly reset time.

### Five-hour balance and colors

The ring shows the remaining five-hour quota, when provided. Each card includes the available reset countdowns.

Sidebar and visual tooltip colors shift gradually from green through yellow and orange to red as the remaining balance falls. Status bar indicators use discrete warning levels: red indicates an exhausted daily budget or a weekly/five-hour balance below 20%. The status bar uses the color of the most urgent indicator. Stale readings use neutral colors and do not produce budget notifications.

### Status bar and hover details

Pin a card to keep its indicator visible while you work. Hover over the indicator to check balances, the daily plan, reset countdowns and data freshness. Click it to open the overview.

<img src="media/screenshots/status-bar-tooltip.png" alt="Codex status bar indicator with a visual hover card showing weekly quota, daily allowance, five-hour quota and data freshness" width="420">

*Quota details on hover. Choose a visual card or a text tooltip in settings.*

<img src="media/screenshots/gemini-tooltip.png" alt="Gemini status bar hover card showing an exhausted daily budget and negative extra alongside weekly and five-hour balances" width="420">

*The Gemini hover card shows the daily deficit and a warning when it is time to reduce usage.*

## Configure quota sources, status bar and language

Open the extension's settings to configure:

| Setting | Purpose |
| --- | --- |
| **Codex Mode** / **Google Mode** | `auto` detects the CLI and hides missing sources; `on` also shows errors when the CLI is missing; `off` disables the source. Google Mode controls Antigravity. |
| **Codex Path** / **Agy Path** | Override CLI discovery with an absolute executable path. |
| **Language** | Choose automatic or a supported language. Reload the window to apply. Automatic follows the IDE language, falling back to English. |
| **Day Boundary** | Choose local calendar days (default) or 24-hour quota-cycle days. |
| **Tooltip Style** | Choose a visual status bar hover card (default) or a text tooltip. |
| **Notifications** | Enable or disable daily budget exhaustion and extra allowance notifications. |

Card selections in the status bar are remembered between sessions. Command names and settings descriptions follow the IDE's display language even when you select a different language for AI Quotas.

<img src="media/screenshots/overview-and-settings.png" alt="AI Quotas sidebar beside settings for provider modes, CLI paths, day boundaries and interface language" width="760">

*Keep quota cards beside your settings: choose provider modes, CLI paths, day boundaries and the interface language.*

## Enter Antigravity quotas manually

Run **AI Quotas: Enter Antigravity quotas manually**. Select an existing group or add one, enter the remaining percentage, and optionally enter its reset time in local `YYYY-MM-DD HH:MM` format. Leave a quota window blank to skip it.

You can update or delete manual entries through the same command. Manual data can replace an unavailable or stale automatic snapshot when the manual entry is at least as recent; a fresh automatic snapshot takes precedence. Manual entries also become stale and should be updated when needed.

## Data and privacy

AI Quotas launches your installed CLIs to request quota information. It does not ask you to paste account passwords or API keys, and it does not read or store CLI authentication tokens itself.

Quota snapshots, manual entries, status bar selections, and notification history are stored in the local IDE profile. The extension does not add its own telemetry or send data to an AI Quotas server. The CLIs may contact their providers and use their own authentication, storage, and telemetry settings.

## Shared Claude and GPT quota in Antigravity

Antigravity may report **Claude and GPT models** as one shared quota group. AI Quotas displays that group alongside Codex and Gemini and lets you choose whether to show it in the status bar.

<img src="media/screenshots/shared-model-quota.png" alt="Shared Claude and GPT models card showing one weekly quota, daily allowance and an unknown five-hour reset time" width="420">

*One card for the shared quota returned by Antigravity. The ⏱ — indicator means the provider did not supply a reset time.*

## Compatibility and limitations

- **macOS:** installation and quota retrieval have been tested in Antigravity IDE.
- **Windows and Linux:** platform-specific paths and launch handling are implemented, but have not yet been tested on real systems.
- Only quota windows returned by the provider are shown. Some accounts may not expose the expected weekly or five-hour limits.
- Antigravity can return a shared **Claude and GPT models** group. This is one shared quota, not independent Claude and GPT balances. Groups do not prove which models you have used.
- CLI interfaces can change. If refreshing fails, check the error in **Quotas and daily budget**, verify your CLI login and version, and set an explicit CLI path if necessary.
- AI Quotas is an independent project and is not affiliated with or endorsed by OpenAI, Google, or Anthropic. Brand marks belong to their respective owners; icon attribution is included with the extension.

## Development

Run tests and create a VSIX from this directory:

```sh
npm test
npx @vscode/vsce package
```

The status icon font is included in the repository. To rebuild it after changing icon sources, install Python `fonttools` and run:

```sh
python3 scripts/build-icons.py
```

Runtime translations use keys in `src/locales/en.json`. To add a language, create a catalog with the same keys and placeholders, register it in `src/i18n.js` and the language setting, and add `package.nls.<language>.json` for extension metadata. Tests check catalog keys and placeholders.

## Migrating from the local preview

Version 0.4.0 uses the publisher ID `kakyhac.ai-quota-monitor`. If you installed the earlier `local-quota-tools.ai-quota-monitor` preview, disable or uninstall it before installing the new extension to avoid duplicate indicators. Existing settings retain the same keys, but saved snapshots, manually entered quotas, notification history, and status-bar selections belong to the previous extension and must be recreated as needed.
