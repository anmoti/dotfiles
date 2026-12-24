# anmoti/dotfiles エージェント向け指示

Claude Code、OpenCode、Codex、Antigravity、Pi が共通で読む指示です。
短く保つため、詳細は `docs/` に分けています。

## 概要

chezmoi で管理する個人用 dotfiles です。パッケージ管理は Nix + Home Manager (スタンドアロン。NixOS ではない) です。
主な対象は x86_64-linux です。
設定対象の多く (Hyprland、AI 連携など) は変化が速いので、設定キーやオプションを書く前に、公式ドキュメントで実在を確認してください。

## 必ず守ること

- bookmark や change の名前を指定されたら、その change を直します。その上で作業し、似た change を新しく作りません。
- workspace の基点を独断で決めません。`main` や `@` を前提にせず、`jj log -r 'bookmarks()'` で確認します。候補が複数あれば質問します。
- chezmoi のソースからファイルを削除したときは、ユーザーにホームディレクトリ側の対応するファイルを手動で削除するよう依頼します (chezmoi は消しません)。ただし `dot_config/home-manager/`、`dot_config/nvim/`、`dot_config/pi/agent/extensions/` は適用時に消えるので、依頼しません。
- 秘密情報は平文でコミットしません。必要なものは `doppler` などで適用時に取得します。
- 範囲や対象があいまいなときは、復唱して確認してから動きます。

## コマンド

```bash
chezmoi diff                                   # 適用前の差分確認 (これを実行してから apply する)
chezmoi --source /path/to/workspace diff       # 特定の workspace の内容だけを確認する
chezmoi cat <file>                             # テンプレートのレンダリング結果を確認する
nix fmt                                        # Nix のコードを整形する (dot_config/home-manager で実行)
hm update [input...]                           # flake の入力を更新する (flake.lock の chezmoi への反映を確認される)
hm skills                                      # スキル取得元 (npins) を更新する
hm list                                        # インストール済みパッケージをサイズ付きで一覧する
```

Home Manager の反映は `chezmoi apply` が自動で行います (`docs/home-manager.md`)。

## 詳細ドキュメント

次の作業の前に、対応するファイルを全文読んでください。

- `docs/README.md`: `AGENTS.md` や `docs/` を編集するとき。変更したファイルと更新すべき docs の対応表、書き方の規約があります。
- `docs/workspaces.md`: jj workspace を作る・基点を決める・jj を操作するとき。
- `docs/chezmoi.md`: chezmoi 管理のファイルを追加・削除・テンプレート化するとき。chezmoi と Home Manager のどちらに置くかを決めるとき。
- `docs/home-manager.md`: `dot_config/home-manager/` を変更するとき (パッケージ追加、AI エージェントの指示・スキル・MCP を含む)。
- `docs/neovim.md`: `dot_config/nvim/` を変更するとき。
- `docs/pi-extensions.md`: `dot_config/pi/agent/extensions/` を変更するとき。

## ドキュメントの保守

設定やコードを変更したら、対応する `docs/*.md` を**同じ変更の中で**更新します。
どのファイルを更新するか、書き方、長さの上限は `docs/README.md` にあります。`AGENTS.md` や `docs/` を編集する前に、全文読んでください。
