# AI Quotas

AI Quotas shows Codex and Antigravity quota groups, five-hour and weekly balances, and a suggested daily budget in the sidebar and status bar. The daily budget is an estimate, not an additional provider limit. The budget carries forward unused shares and accounts for overspending.

The extension automatically detects the supported CLIs and hides unavailable providers. Use the **Codex Mode** and **Google Mode** settings to turn a provider off or show its errors even when the CLI is missing. A detected CLI does not guarantee that it is signed in or provides quota data. Antigravity groups can also be entered manually using **AI Quotas: Enter Antigravity quotas manually**. These are quota groups returned by the provider, not evidence that a particular model was used.

Codex requires a signed-in Codex CLI. Antigravity requires `agy` 1.1.11 or later signed into the same Google account as the IDE. Set **Codex Path** or **Agy Path** to an absolute executable path if automatic detection fails. Snapshots and notification state are stored in the local IDE profile. Quotas refresh every five minutes while the window is active.

The interface language can be selected in **AI Quotas: Language** (automatic, Russian or English). Reload the window to apply changes. In automatic mode it follows the IDE language. Command titles and settings descriptions follow the IDE language. macOS, Linux and Windows paths are supported; platform compatibility still requires testing on each platform.

## Build

```sh
npm test
npx @vscode/vsce package --allow-missing-repository
```

Install the resulting VSIX using **Extensions: Install from VSIX…**. If editing the indicator icons, install Python `fonttools` and run `python3 scripts/build-icons.py`.

## Adding a language

Runtime messages use keys in `src/locales/en.json` and `src/locales/ru.json`. To add a language, create a catalog with the same keys and placeholders, register it in `src/i18n.js`, and add a corresponding `package.nls.<language>.json` for extension metadata. Unsupported languages fall back to English. Run `npm test` to check catalog keys and placeholders.
