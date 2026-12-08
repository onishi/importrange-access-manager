# OAuth 設定手順

この拡張機能は Google Sheets API でスプレッドシートを読み取ります。そのため、種類が **Chrome 拡張機能** の OAuth 2.0 クライアントが必要です。
このクライアントは、1 つの拡張機能 ID に結び付きます。

## 1. 拡張機能の ID を固定する（開発時）

```bash
npm run gen-key
```

`EXTENSION_KEY=...` と拡張機能の ID が表示され、秘密鍵が `.extension-key.pem` に保存されます。
このファイルは Git の管理対象外です。他人に渡さないでください。表示された鍵を `.env` に書きます。

```
EXTENSION_KEY=MIIBIjANBg...
```

Chrome ウェブストアで公開するときは、ストアが割り当てる ID を使います。
ストアの公開鍵を `EXTENSION_KEY` に設定するか、ストアの ID 用に OAuth クライアントをもう 1 つ作成してください。

## 2. Google Cloud プロジェクトの設定

1. https://console.cloud.google.com/ を開き、プロジェクトを作成（または選択）します。
2. **API とサービス → ライブラリ** で **Google Sheets API** を有効にします。
3. **API とサービス → OAuth 同意画面**（Google Auth Platform の「ブランディング」「対象」「データアクセス」）を設定します。
   - ユーザーの種類: **外部**（Workspace 組織内だけで使う場合は **内部**）
   - 次のスコープを追加します。
     - `https://www.googleapis.com/auth/spreadsheets.readonly`
     - `https://www.googleapis.com/auth/spreadsheets`（アクセス許可を実行するときだけ使用）
   - アプリが「テスト」状態の間は、使う Google アカウントをテストユーザーに追加します。
4. **API とサービス → 認証情報 → 認証情報を作成 → OAuth クライアント ID** を開きます。
   - アプリケーションの種類: **Chrome 拡張機能**
   - アイテム ID: 手順 1 で表示された拡張機能の ID
5. 発行されたクライアント ID を `.env` に書きます。

```
OAUTH_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
```

## 3. ビルドと読み込み

```bash
npm install
```

```bash
npm run build
```

1. `chrome://extensions` を開き、**デベロッパー モード**をオンにします。
2. **パッケージ化されていない拡張機能を読み込む**で `dist/` を選びます。
3. 表示された ID が、手順 1 の ID と一致することを確認します。

## 注意事項

- `chrome.identity.getAuthToken` がログインに使うのは、**Chrome プロファイルの Google アカウント**です。
  スプレッドシートのタブで選んでいるアカウント（`/u/1/` など）は使われません。
  操作に使うアカウントは、拡張機能の画面に表示されます。
- `spreadsheets` スコープは Google の「センシティブなスコープ」です。一般公開するには、OAuth アプリの審査（確認）が必要です。
