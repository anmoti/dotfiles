# pi 拡張 (`dot_config/pi/agent/extensions/`)

`dot_config/pi/agent/extensions/` を変更するときの規約です。

## 置き場所

- Home Manager ではなく chezmoi 側に置きます。
  理由: 編集を Home Manager の switch を挟まず `/reload` で試せるようにするためです。
  switch を通すと 1 回の修正に数分かかり、試行錯誤の速度が落ちます。
- この判断は `docs/chezmoi.md` の「chezmoi と Home Manager の役割分担」の例外にあたります。
  パッケージ (バイナリ) の管理は Home Manager 側のままです。

## 構成

- どの拡張があるかは `dot_config/pi/agent/extensions/` を参照してください。
- プロバイダー追加の拡張は `dynamic-provider` の共通実装を使います。
  共通処理を直すときは、影響する拡張をすべて確認してください。

## プロンプト履歴

- `prompt-history` は、現在の作業ディレクトリの過去セッションからユーザーのプロンプトを読み込み、エディタの履歴に追加します。
  これにより、新しいセッションでも ↑/↓ で過去のプロンプトを呼び出して再送できます。
- 履歴は `ctx.sessionManager.getSessionDir()` のセッション JSONL から読みます。
  スラッシュコマンド、`!` で始まるインラインバッシュ、スキル展開ブロックは履歴に含めません。
- 既存のエディタ実装 (`pi-zentui` など) を置き換えず、`ctx.ui.getEditorComponent()` で取得したファクトリをラップします。
  エディタを差し替える拡張と併用するため、この形を保ってください。

## カタログの反映

- `dynamic-provider` を使う拡張は、同梱の `models.json` より `~/.config/pi/agent/models-store.json` のキャッシュを優先します。
  `chezmoi apply` で `models.json` や `catalog.ts` を更新しても、キャッシュが新しい (取得から 6 時間以内の) うちは古い内容が使われます。
- `pi update --models` は組み込みプロバイダーのみを更新し、拡張をロードしません (`pi` 1.10.0 で確認)。
  拡張のカタログを強制的に取り直すときは、pi の `/model` ピッカーから更新するか、`~/.config/pi/agent/models-store.json` の該当プロバイダーの `checkedAt` を `0` にして再起動 (`/reload`) します。

## 価格 (cost) の取得

- `/v1/models` が価格を返さない場合、拡張側で別の取得元から補います。
  どの取得元を使うかと変換規則は、各拡張の `catalog.ts` の `computeCost` とそのコメントにあります。
- 価格を返さないモデルがあるのは異常ではありません。無料キャンペーン中のモデルは 0 円として扱います。

## 型チェック

- 拡張は TypeScript ファイルとして直接読み込まれるため、このリポジトリにビルド手順はありません。
  変更後は pi を `/reload` して動作を確認します。
