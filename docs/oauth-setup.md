# OAuth setup

The extension reads spreadsheets with the Google Sheets API, so it needs an OAuth 2.0 client of
type **Chrome Extension**. That client is tied to one extension ID.

## 1. Give the extension a fixed ID (development)

```bash
npm run gen-key
```

This prints `EXTENSION_KEY=...` and the extension ID, and saves the private key to `.extension-key.pem`.
The file is git-ignored; keep it private. Put the key in `.env`:

```
EXTENSION_KEY=MIIBIjANBg...
```

When you publish to the Chrome Web Store, use the ID that the store assigns instead.
Copy the store's public key into `EXTENSION_KEY`, or create a second OAuth client for the store ID.

## 2. Google Cloud project

1. Open https://console.cloud.google.com/ and create (or choose) a project.
2. **APIs & Services → Library**: enable **Google Sheets API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding / Audience / Data access):
   - User type: *External* (or *Internal* for a Workspace-only tool).
   - Add the scopes:
     - `https://www.googleapis.com/auth/spreadsheets.readonly`
     - `https://www.googleapis.com/auth/spreadsheets` (used only when you grant access)
   - While the app is in *Testing*, add your Google account(s) as test users.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Chrome Extension**
   - Item ID: the extension ID from step 1
5. Copy the client ID into `.env`:

```
OAUTH_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
```

## 3. Build and load

```bash
npm install
```

```bash
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select `dist/`.
Check that the ID shown matches the one from step 1.

## Notes

- `chrome.identity.getAuthToken` signs in with the **Google account of the Chrome profile**.
  It does not use the account selected in a Sheets tab (`/u/1/`). The extension shows which account it uses.
- Publishing with the `spreadsheets` scopes requires Google's OAuth app verification for sensitive scopes.
