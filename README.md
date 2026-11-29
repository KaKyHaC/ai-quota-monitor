# AI Quotas: Codex & Antigravity

**Know your limits. Make your AI quota last.**

Track Codex and Antigravity quotas, reset countdowns, and a daily usage budget without leaving your editor. AI Quotas shows your weekly and five-hour balances in the sidebar and status bar, then turns your weekly allowance into a practical daily plan.

Unused daily allowance carries forward, so you can see when there is room to use more and when to slow down. The daily budget is a planning estimate; your provider’s actual rate limits still apply.

Built for Antigravity IDE, with an interface available in 15 languages and an independent language selector.

## At a glance

<img src="media/screenshots/quota-cards.png" alt="Codex and Gemini quota cards showing weekly balances, daily budgets and five-hour reset countdowns" width="380">

*Weekly balance, daily allowance and five-hour limits in one overview.*

![Status bar indicators and quota tooltip](media/screenshots/status-bar-tooltip.png)

*Keep selected groups in the status bar and hover for quota details and reset times.*

## Quota monitoring and daily planning

- **Weekly and five-hour balances** for the quota groups your providers return.
- **Rate-limit reset countdowns** for each available quota window; unknown reset times are clearly marked.
- **A daily usage budget** that accounts for unused allowance and overspending.
- **Compact status bar indicators** for the groups you choose, with detailed quota and reset information on hover.
- **Freshness labels** that distinguish automatic, manual, and stale data; click a card’s freshness label to refresh.
- **Notifications** when your daily budget runs out or a reserve remains near the end of the weekly cycle.

Codex and Antigravity are detected through their local CLIs. Unavailable sources are hidden in automatic mode. You can also enter Antigravity quotas manually.

## Get started

1. Install AI Quotas. For a downloaded VSIX, run **Extensions: Install from VSIX…** and select the file.
2. Sign in to the CLI for each provider you want to monitor:
   - **Codex:** use a Codex CLI signed in with your ChatGPT account. AI Quotas looks for the CLI bundled with the OpenAI extension, then searches `PATH`.
   - **Antigravity:** use `agy` version **1.1.11 or later**, signed in to the same Google account as your IDE. AI Quotas searches `~/.gemini/bin/agy`, then `PATH`.
3. Open **AI Quotas** in the activity bar. If a CLI is not found, set its absolute path in the extension settings.
4. Select **In status bar** on any card you want to keep visible while working.

Quotas refresh every five minutes while the IDE window is active. Use **AI Quotas: Refresh quotas** for an immediate refresh.

## Read the indicators

### Weekly balance

The percentage and horizontal bar show the remaining weekly quota. Columns divide that quota into daily shares. Usage empties the columns from left to right; a marker identifies the current day of the weekly cycle.

By default, days follow local calendar dates and change at midnight. A weekly cycle that starts or ends during a day has partial first and last bars, so it can span eight bars. Their shares are proportional to their duration. The **Day Boundary** setting can instead use seven 24-hour days aligned with the weekly quota reset. Changes apply immediately.

### Available today

AI Quotas starts its daily plan at the provider's weekly reset. Each day adds a share of the weekly quota to the cumulative allowance, proportional to the time in that day within the cycle. Unused allowance carries forward; earlier overspending reduces what is available later.

**Available today** expresses the remaining daily budget relative to one daily share. It can exceed 100% when you have saved allowance. For example, 150% means you have one and a half daily shares available.

This is a planning estimate calculated by AI Quotas. Your provider's actual limits continue to apply. The calculation needs fresh weekly data and a known weekly reset time.

### Five-hour balance and colors

The ring shows the remaining five-hour quota, when provided. Each card includes the available reset countdowns.

Green indicates sufficient allowance, yellow a lower balance, and red an exhausted daily budget or a weekly/five-hour balance below 20%. The status bar uses the color of the most urgent indicator. Stale readings use neutral colors and do not produce budget notifications.

## Configure quota sources, status bar and language

Open the extension's settings to configure:

| Setting | Purpose |
| --- | --- |
| **Codex Mode** / **Google Mode** | `auto` detects the CLI and hides missing sources; `on` also shows errors when the CLI is missing; `off` disables the source. Google Mode controls Antigravity. |
| **Codex Path** / **Agy Path** | Override CLI discovery with an absolute executable path. |
| **Language** | Choose automatic or a supported language. Reload the window to apply. Automatic follows the IDE language, falling back to English. |
| **Day Boundary** | Choose local calendar days (default) or 24-hour quota-cycle days. |
| **Notifications** | Enable or disable daily budget and end-of-cycle reserve notifications. |

Card selections in the status bar are remembered between sessions. Command names and settings descriptions follow the IDE's display language even when you select a different language for AI Quotas.

![AI Quotas overview and extension settings](media/screenshots/overview-and-settings.png)

*Choose provider modes, CLI paths, notifications and the extension language.*

## Enter Antigravity quotas manually

Run **AI Quotas: Enter Antigravity quotas manually**. Select an existing group or add one, enter the remaining percentage, and optionally enter its reset time in local `YYYY-MM-DD HH:MM` format. Leave a quota window blank to skip it.

You can update or delete manual entries through the same command. Manual data can replace an unavailable or stale automatic snapshot when the manual entry is at least as recent; a fresh automatic snapshot takes precedence. Manual entries also become stale and should be updated when needed.

## Data and privacy

AI Quotas launches your installed CLIs to request quota information. It does not ask you to paste account passwords or API keys, and it does not read or store CLI authentication tokens itself.

Quota snapshots, manual entries, status bar selections, and notification history are stored in the local IDE profile. The extension does not add its own telemetry or send data to an AI Quotas server. The CLIs may contact their providers and use their own authentication, storage, and telemetry settings.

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
