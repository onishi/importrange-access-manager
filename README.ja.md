# IMPORTRANGE Access Manager

Google スプレッドシートのIMPORTRANGEのアクセス許可を一括管理。

[English README](README.md)

> **現在の状態: Phase 0（技術検証）。** このリポジトリにあるのは検証用の PoC ページです。完成版のポップアップ UI はまだありません。
> アクセス許可は **Google の非公開エンドポイント** を使います。Chrome 拡張機能から実アカウントで動くかは、まだ確認していません。
> 詳細は [docs/technical-verification.md](docs/technical-verification.md) を参照してください。

## 現在の実装状況

| 機能 | 状態 |
|---|---|
| スプレッドシートのタブ判定・ID 取得 | 実装済み・ユニットテスト済み |
| 全シートの数式取得（Sheets API、`valueRenderOption=FORMULA`） | 実装済み・モックでのみテスト |
| IMPORTRANGE の参照元検出（URL、ID、ネスト、セル参照、名前付き範囲） | 実装済み・ユニットテスト済み |
| 許可状況の推定（許可済み/未許可/エラー/不明） | 実装済み。エラーメッセージの判定パターンは**未検証** |
| アクセス許可（非公開エンドポイント、`src/lib/unofficial/` に隔離） | 実装済み・**未検証** |
| ポップアップ UI・多言語 UI・ダークモード | Phase 1（検証後） |

## ビルド

必要環境: Node.js 20 以上、Chrome 116 以上。

```bash
npm install
```

```bash
npm run build
```

`npm run build` で `dist/` にパッケージ化されていない拡張機能が出力されます。事前に [OAuth 設定](docs/oauth-setup.md)（英語）を済ませてください。

```bash
npm test
```

## インストール（パッケージ化されていない拡張機能）

1. `chrome://extensions` を開き、「デベロッパー モード」をオンにします。
2. 「パッケージ化されていない拡張機能を読み込む」で `dist/` を選びます。
3. スプレッドシートを開いてツールバーのボタンを押すと、そのスプレッドシートの PoC ページが開きます。

## プライバシー

- 外部サーバーは使いません。通信先は Google（`sheets.googleapis.com`、`docs.google.com`）だけです。
- トークンは Chrome の identity キャッシュにだけ置かれ、拡張機能のストレージには保存しません。
- アクセス許可は、ボタン操作と確認の後にだけ実行します。
