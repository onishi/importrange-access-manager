# IMPORTRANGE Access Manager

Manage and grant IMPORTRANGE access permissions in Google Sheets with a single click.

[日本語版 README（メイン）](README.md)

> **Status: Phase 0 (technical verification).** This repository contains a proof-of-concept page, not the finished popup UI.
> Granting access relies on an **undocumented Google endpoint**. It has not yet been verified from a Chrome extension on a real account.
> See [docs/technical-verification.md](docs/technical-verification.md) (Japanese).

## What works so far

| Part | State |
|---|---|
| Detect a Google Sheets tab and its spreadsheet ID | Implemented, unit-tested |
| Read the formulas of all sheets (Sheets API, `valueRenderOption=FORMULA`) | Implemented, tested with mocks only |
| Find IMPORTRANGE sources: URLs, bare IDs, nested calls, cell references, named ranges | Implemented, unit-tested |
| Infer access status (granted / needs access / error / unknown) from cell errors | Implemented. The error-message patterns are **not verified** |
| Grant access (undocumented endpoint, isolated in `src/lib/unofficial/`) | Implemented. **Not verified** |
| Popup UI, i18n UI, dark mode | Phase 1 (after verification) |

## Build

Requirements: Node.js 20+ and Chrome 116+.

```bash
npm install
```

```bash
npm run build
```

`npm run build` writes the unpacked extension to `dist/`. Set up OAuth first; see [docs/oauth-setup.md](docs/oauth-setup.md) (Japanese).

```bash
npm test
```

```bash
npm run typecheck
```

## Install (unpacked)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select `dist/`.
3. Open a Google spreadsheet and click the toolbar button. The PoC page opens for that spreadsheet.

## Layout

```
src/
  lib/spreadsheet-url.ts     URL / ID detection
  lib/formula-parser.ts      IMPORTRANGE parsing (pure)
  lib/sheets-api.ts          Official Sheets API calls (read-only scope)
  lib/scan.ts                Finds sources and their status
  lib/status.ts              Status inference rules
  lib/grant.ts               Runs grants one by one; failures don't stop the rest
  lib/unofficial/            Undocumented endpoint (isolated)
  lib/auth.ts                chrome.identity
  poc/                       Phase 0 verification page
tests/                       Vitest unit tests
docs/                        Verification report, OAuth setup
```

## Privacy

- No backend. Requests go only to Google (`sheets.googleapis.com`, `docs.google.com`).
- Tokens stay in Chrome's identity cache and are never written to extension storage.
- Granting runs only when you click a button and confirm.
