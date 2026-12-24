# docs/ の保守と対応表

`AGENTS.md` と `docs/` は、Claude Code、OpenCode、Codex、Antigravity、Pi が共通で読みます。
設定やコードを変更したら、対応するドキュメントを**同じ変更の中で**更新します。後回しにしません。

| 変更した場所 | 更新するファイル |
|---|---|
| `dot_config/home-manager/` (`modules/ai/sections/` を含む) | `docs/home-manager.md` |
| `dot_config/nvim/` | `docs/neovim.md` |
| jj の運用、workspace の作り方・基点の決め方 | `docs/workspaces.md` |
| `dot_config/pi/agent/extensions/` | `docs/pi-extensions.md` |
| `.chezmoi*`、`.chezmoiscripts/`、`.chezmoitemplates/`、`dot_config/udev/`、命名規則、chezmoi と Home Manager の分担 | `docs/chezmoi.md` |
| インストール手順、必要パッケージ、スクリプトの説明 (人間向け) | `README.md` |
| エージェントが常に守るべき規則 | `AGENTS.md` |
| `AGENTS.md` や `docs/` の書き方・制約 | `docs/writing-docs.md` |

- 上の表のどれにも当てはまらない変更で、エージェントが知るべき事情が増えるなら、docs を追加します。
  追加したら、この表に載せ、作業前に読む必要があるものは `AGENTS.md` の「詳細ドキュメント」にも載せます。
- 変更したのにドキュメントを更新しない場合は、更新が不要な理由を報告に書きます。
- 実際に `AGENTS.md` や `docs/` を編集するときは、`docs/writing-docs.md` を全文読んでから書きます。
