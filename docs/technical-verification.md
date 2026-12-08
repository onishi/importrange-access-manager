# 技術検証結果（Phase 0）

最終更新: 2026-12-08
ステータス: **机上調査と PoC 実装まで完了。実機（ログイン済み Chrome + 実スプレッドシート）での検証は未実施。** ユーザーの判断で、実機での検証の前に Phase 1（ポップアップ UI）の実装に進んでいます。

この文書の「確認済み」は、何で確認したかを併記したものに限ります。
それ以外は「報告あり」「推定」「未検証」として扱います。

## 0. 結論（要約）

| 項目 | 結論 | 根拠 |
|---|---|---|
| アクセス許可の公式 API | **なし** | Sheets API の `importFunctionsExternalUrlAccessAllowed` は IMPORTXML/IMPORTHTML 等の外部 URL 用で、IMPORTRANGE には効かないと報告されている |
| 非公開エンドポイント | 報告あり。**拡張機能からの利用は未検証** | 公開されている Apps Script の実例あり（後述） |
| 認証方式 | OAuth アクセストークン（`Authorization: Bearer`）。`chrome.identity.getAuthToken` で取得 | Apps Script の実例が `ScriptApp.getOAuthToken()` を Bearer で送っている |
| 必要スコープ | `https://www.googleapis.com/auth/spreadsheets`（報告） | 同上の記事で、IMPORTXML 用エンドポイントは `spreadsheets` スコープのみで動いたとの記述 |
| 数式の取得 | Sheets API v4 `values.batchGet`（`valueRenderOption=FORMULA`）で全シートを 1 リクエスト | 公式ドキュメント記載の機能。ユニットテストはモックで確認 |
| 許可状況の判定 | 公式手段なし。`effectiveValue.errorValue`（type=`REF` とメッセージ）から**推定**。判定できなければ「不明」 | errorValue のメッセージ文言は未検証 |

**Phase 1 に進む前に、ユーザー環境で後述の「実機検証チェックリスト」を実行する必要があります。**
この環境（クラウドコンテナ）には Google にログインしたブラウザがないため、実機での確認ができませんでした。

## 1. アクセス許可の方法

### 1.1 公式 API

- Google Sheets API / Drive API に、IMPORTRANGE の「アクセスを許可」に相当する公開メソッドは見つかりませんでした。
- `spreadsheets.batchUpdate` の `updateSpreadsheetProperties` に
  `importFunctionsExternalUrlAccessAllowed` があります。
  これは IMPORTDATA / IMPORTHTML / IMPORTFEED / IMPORTXML / IMAGE の外部 URL アクセス用です。
  IMPORTRANGE には同様のプロパティが存在しないと報告されています（Google Apps Script Pulse, 2024-05）。
  また、一度 `true` にすると API では `false` に戻せないと報告されています。

### 1.2 非公開エンドポイント

```
POST https://docs.google.com/spreadsheets/d/{destinationId}/externaldata/addimportrangepermissions?donorDocId={sourceId}
```

- `destinationId`: IMPORTRANGE 数式を含むスプレッドシート（いま開いているもの）
- `donorDocId`: 参照元スプレッドシート
- 公開例: Kanshi Tanaike 氏の gist（「Allowing Access by IMPORTHTML, IMPORTDATA, IMPORTFEED, IMPORTXML, and IMPORTRANGE on Google Spreadsheet with Google Apps Script」、2024 年公開、2025-01 更新）。
  Apps Script から `UrlFetchApp.fetchAll` で上記 URL に POST しています。
  ヘッダーは `authorization: "Bearer " + ScriptApp.getOAuthToken()` だけです。本文、Cookie、`X-Same-Domain` は使っていません。
  任意のクエリ `includes_info_params=true&cros_files=false` も記載されています。
- 同記事には、レスポンスの仕様、ステータスコード、レート制限の記述がありません（サンプルはレスポンスを無視しています）。

### 1.3 項目別の検討

| 観点 | 検討結果 | 状態 |
|---|---|---|
| 認証方法 | OAuth 2.0 アクセストークンを Bearer で送る。拡張機能では `chrome.identity.getAuthToken` で取得する。 | 報告あり・拡張機能では未検証 |
| OAuth スコープ | 読み取りは `spreadsheets.readonly`、許可操作は `spreadsheets`。許可操作の時点で初めて `spreadsheets` を要求し（段階的認可）、最小権限にする。 | `spreadsheets` で足りるかは未検証。`drive` などが必要な可能性あり |
| Cookie・セッション | **Cookie は送らない**（`credentials: 'omit'`）。トークンのアカウントだけが操作主体になり、ブラウザの別アカウントのセッションが混ざらない。 | 設計判断。トークンだけで受け付けられるかは未検証 |
| CSRF 対策 | Web UI は Cookie 認証と XSRF トークンを使うと考えられる。Bearer 認証では XSRF トークンが不要だと推定（Apps Script の例はトークンなしで動作）。XSRF トークンをページから抜き出すような回避実装は**しない**。 | 推定 |
| CORS | 拡張機能のページとサービスワーカーから、`host_permissions` に含まれるオリジンへの `fetch` は CORS の制約を受けない。そのため `https://docs.google.com/spreadsheets/*` を host permission に入れる。Sheets API（googleapis.com）は CORS 対応なので host permission は不要。 | Chrome の仕様。実リクエストは未検証 |
| 複数 Google アカウント | `getAuthToken` は **Chrome プロファイルのアカウント**のトークンを返す。タブで `/u/1/` などの別アカウントを開いていても、そちらにはならない。対策: (1) ポップアップに操作アカウントのメールを常に表示する。(2) URL に `/u/N/`（N≥1）があれば警告する。(3) 参照先を API で読めなければエラーにする（アカウント違いの検出になる）。 | 設計。Phase 2 で `launchWebAuthFlow` + `login_hint` によるアカウント選択を検討する |
| レスポンス・エラー仕様 | 非公開のため不明。2xx を「リクエスト成功」とし、**実際に数式が読めるようになったかは再スキャンで確認**する。401 はトークンを破棄して 1 回だけ再試行する。リダイレクトは追わない（ログイン画面への誘導を成功と誤認しないため）。 | PoC でレスポンス本文の先頭 500 文字を画面表示して確認する |
| 拡張機能からの利用可否 | 技術的には上記の構成で呼び出せる見込み。 | **未検証（最重要）** |
| ポリシー | 下記 1.4 を参照 | — |

### 1.4 ポリシー上の整理（リスク）

- **非公開エンドポイント**: Google が文書化していない内部 API です。予告なく変更・廃止される可能性があります。そのため `src/lib/unofficial/` に隔離し、使えなくなった場合は「セルを開いて手動で許可」するリンク（`cellUrl`）に切り替えられるようにします。
- **Google API 利用規約**: 非公開エンドポイントの利用は明示的に許可されたものではありません。グレーゾーンとして README とストア説明に明記します。
- **Chrome Web Store**: 単一目的・最小権限・プライバシーポリシー・Limited Use への準拠が必要です。`spreadsheets` は Google OAuth の「センシティブスコープ」なので、公開時に **OAuth 同意画面の審査（verification）** が必要です。審査で非公開エンドポイントの利用が問題になる可能性があります。
- **ユーザーの明示操作のみ**: 許可処理はボタン操作と確認ダイアログの後にだけ実行します。自動・バックグラウンドでは実行しません。
- **権限のない参照元への付与はしない**: 付与の前に参照元を Sheets API で読めるか確認し、読めない（403/404）参照元はスキップします（`grant.ts`）。
- **影響範囲の明示**: 許可は参照範囲に限定されません。参照先の編集者が参照元の任意の範囲を取得できるようになることを、確認ダイアログで表示します。

### 1.5 代替手段（非公開 API が使えない場合）

1. **セルへのリンク（実装済みの関数: `cellUrl`）**: 未許可のセルを `#gid=..&range=A1` 付きで開き、ユーザーが標準の「アクセスを許可」ボタンを押します。確実でポリシー上も安全ですが、参照元ごとに 1 クリックずつ必要です。
2. **コンテンツスクリプトによる UI 操作の自動化**: ユーザーの明示操作を起点に、セルを選択して「アクセスを許可」ボタンを押します。DOM 構造に強く依存して壊れやすく、`docs.google.com` へのコンテンツスクリプト注入が必要になります。1 が不十分な場合の最終手段とします。
3. **Apps Script アドオン**: 同じ非公開エンドポイントを使うので、リスクは変わりません。拡張機能単体という要件からも外れます。

## 2. 数式の取得方法

1. `spreadsheets.get?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,sheetType)` でシート一覧を取得します（1 リクエスト）。
2. `values.batchGet?valueRenderOption=FORMULA&ranges='Sheet1'&ranges='Sheet2'...` で全シートの数式を取得します（URL が 8,000 文字を超える場合だけ分割。通常は 1 リクエスト）。
   - グラフシート（`sheetType: OBJECT`）は除外します。
   - `IMPORTRANGE` を含む文字列だけを解析します。
3. 参照元が `A1` や名前付き範囲のセルは、`values.batchGet?valueRenderOption=UNFORMATTED_VALUE` でまとめて値を読み、ID を抽出します。存在しない名前があると 400 でバッチ全体が失敗するため、その場合だけ 1 件ずつ再試行します。
4. IMPORTRANGE のあるセルの結果を、`spreadsheets.get?includeGridData=true&ranges=...&fields=sheets(properties.sheetId,data(startRow,startColumn,rowData.values.effectiveValue.errorValue))` で取得します。フィールドマスクで errorValue だけに絞ります。
5. 参照元ごとに `spreadsheets.get?fields=properties.title` を呼び、名前の取得とアクセス確認を兼ねます（並列数 4）。

- リクエスト数は概ね「4 + 参照元の数」で、シート数・セル数にほぼ比例しません。
- 必要なスコープは `spreadsheets.readonly` だけです。
- **大規模シートの懸念**: 手順 2 は全セルの値を返すため、数十万セル規模では応答が数 MB になり得ます。Phase 2 で「シート単位の分割取得」と進捗表示を検討します。
- **未検証**: `values.batchGet` でシート名だけを指定した場合に `values` が A1 起点で返る前提で、セル位置を計算しています（公式ドキュメントの挙動から推定）。

### 数式解析（`formula-parser.ts`、ユニットテスト済み）

| 形式 | 対応 |
|---|---|
| `IMPORTRANGE("https://docs.google.com/spreadsheets/d/ID/edit", ...)` | ✓ |
| `IMPORTRANGE("ID", ...)` | ✓ |
| ネスト（`QUERY(IMPORTRANGE(...))`、`{IMPORTRANGE(..);IMPORTRANGE(..)}`） | ✓ |
| 文字列連結のみ（`"https://..." & "ID"`） | ✓（静的に畳み込む） |
| セル参照（`A1`、`Config!$B$2`、`'Sheet name'!C3`） | ✓（値を読んで解決） |
| 名前付き範囲（`SOURCE_URL`） | ✓（値を読んで解決。存在しない名前は「解決不可」） |
| その他の式（`INDEX(...)`、`"..." & A1` など） | 「解決できない参照」として明示 |
| 文字列内の `IMPORTRANGE`、`MYIMPORTRANGE` 等 | 誤検出しない |
| 区切り文字 `;` | ✓ |

## 3. アクセス許可状況の判定

公式・非公式とも、許可状態を直接返す API は見つかりませんでした。そこで次のように**推定**します。推定の根拠がないものは「不明」とします。

| セルの状態 | 判定 |
|---|---|
| `errorValue.type == REF` かつ「アクセス許可が必要」のメッセージに一致（英語: "connect these sheets" / "Allow access"、日本語: 「シートを接続」/「アクセスを許可」） | 未許可 |
| `REF` だがメッセージが既知のパターンに一致しない（別言語の可能性を含む） | 不明 |
| `LOADING` | 不明 |
| その他のエラー（`VALUE`、`N_A` など：範囲指定の誤り、参照元の不存在など） | エラー |
| エラーなし、かつ IFERROR / IFNA / IF などでエラーを握りつぶしていない | 許可済み |
| エラーなしだが、エラーを握りつぶす関数を含む | 不明 |
| 1 つのセルに複数の参照元（または解決できない参照元）がある | 不明（どの参照元のエラーか特定できないため） |

参照元ごとの集約の優先度は「未許可 > 許可済み > エラー > 不明」です。

**未検証の点（PoC で確認する）:**

- 未許可のときの `errorValue.message` の実際の文言と言語。スプレッドシートのロケールに依存するのか、API 呼び出し側の言語に依存するのか。
- スプレッドシートをブラウザで開いていないときに、API の effectiveValue が再計算済みかどうか（キャッシュされた古い結果の可能性）。
- 許可した直後、再読み込みなしで API 結果が変わるかどうか。

## 4. 実機検証チェックリスト（ユーザー実施）

事前準備は [oauth-setup.md](oauth-setup.md) を参照してください。

1. `OAUTH_CLIENT_ID=... EXTENSION_KEY=... npm run build` を実行し、`dist/` を「パッケージ化されていない拡張機能」として読み込みます。
2. テスト用に、参照元を 3 つ用意します。
   - A: 自分がオーナーで、まだ許可していない
   - B: 許可済み
   - C: 閲覧権限のない他人のシート
   参照先には、A/B/C の IMPORTRANGE、ネスト、セル参照、IFERROR 付きのものを入れます。
3. 参照先を開いて拡張機能のアイコンを押し、ポップアップ下部の **診断** から診断ページを開いて **Scan** を押します。
   - [ ] 同意画面のスコープが「表示のみ」になっているか
   - [ ] Sources 表で、A=needsAccess、B=granted、C=error/unknown（アクセスエラー表示）になるか
   - [ ] 「Raw cell observations」の `error.message` の実際の文言（**この文言を報告してください**）
4. A の **Grant** を押して確認します。
   - [ ] 追加スコープ（スプレッドシートの編集）の同意が求められるか
   - [ ] Log に出る `httpStatus` と `bodySnippet`（**報告してください**）
   - [ ] タブを再読み込みすると A の IMPORTRANGE が表示されるか。再度 Scan すると granted になるか
5. C の Grant を押し、`skipped / noSourceAccess` になり、リクエストが送られないことを確認します（DevTools の Network タブ）。
6. Chrome プロファイルとは別のアカウント（`/u/1/`）で開いたシートで Scan し、何が起きるかを確認します。

チェックリストの結果に応じて、次のように進めます。

- 4 で成功した場合: Phase 1（ポップアップ UI）に進みます。
- 401/403 の場合: スコープ（`drive` の追加）やクエリパラメータ（`includes_info_params=true&cros_files=false`）を変えて再検証します。
- それでも不可の場合: 1.5 の代替手段 1（セルへのリンク）を主機能にして Phase 1 を進めます。

## 参考

- Kanshi Tanaike, "Allowing Access by IMPORTHTML, IMPORTDATA, IMPORTFEED, IMPORTXML, and IMPORTRANGE on Google Spreadsheet with Google Apps Script" — https://gist.github.com/tanaikech/627d86bdea4028c301431443f82f0ac1
- Google Apps Script Pulse, "Allowing access for IMPORTHTML, IMPORTDATA, IMPORTFEED, IMPORTXML, and IMPORTRANGE on behalf of the user in Google Sheets"（2024-05）— 検索結果の要約のみ参照（本文は取得できず）
- Max Makhrov, "Google Apps Script ➡️ Utils. Allow all IMPORTRANGE formulas for a given Spreadsheet"（Medium）— 検索結果の要約のみ参照（本文は取得できず）
- Google ドキュメント エディタ ヘルプ「IMPORTRANGE」— https://support.google.com/docs/answer/3093340
- Sheets API: `ErrorValue`、`values.batchGet`、`spreadsheets.get` の公式リファレンス
