# IMPORTRANGE Access Manager

Manage and grant IMPORTRANGE access permissions in Google Sheets with a single click.

[日本語版 README（メイン）](README.md)

> **Status: Phase 1 (MVP) in progress. Not yet verified on a real account.**
> Granting access relies on an **undocumented Google endpoint**. It has not yet been verified from a Chrome extension on a real account.
> See [docs/technical-verification.md](docs/technical-verification.md) (Japanese).

## What it does

The popup finds every IMPORTRANGE in the open spreadsheet and lists each source spreadsheet with:

- its name
- the number of referencing cells
- its access status (Granted / Needs access / Error / Unknown)
- a link to open it

You can allow access per source or for all sources that need it. You confirm the list first, see progress while it runs and a result for each source, and can retry only the failed ones.

- Status is never guessed. "Allow All" includes only sources detected as needing access.
- **Access is not limited to the referenced range.** Editors of the destination can import any range of an allowed source. The confirmation step says so.
- Sources you cannot open yourself are never granted.
- The extension acts as the **Chrome profile's Google account** and warns when the tab uses another account (`/u/1/`).
- UI in Japanese and English (follows the browser language), light and dark mode.

## Build and install

Requirements: Node.js 20+ and Chrome 116+.

1. Set `OAUTH_CLIENT_ID` and `EXTENSION_KEY` in `.env`; see [docs/oauth-setup.md](docs/oauth-setup.md) (Japanese).
2. Install dependencies and build:

```bash
npm install
```

```bash
npm run build
```

3. Open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and select `dist/`.

```bash
npm test
```

## Privacy

- No backend. Requests go only to Google (`sheets.googleapis.com`, `docs.google.com`).
- Tokens stay in Chrome's identity cache and are never written to extension storage.
- Spreadsheet contents are not stored. Only grant results (spreadsheet IDs and outcomes) are kept in `storage.session`, which is cleared when the browser closes.
- Granting runs only after you click and confirm.
