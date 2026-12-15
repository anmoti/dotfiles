# Home Manager (`dot_config/home-manager/`)

`dot_config/home-manager/` を変更するとき (パッケージ追加、AI エージェントの指示・スキル・MCP を含む) の規約です。

## 構成

- 構成 (`homeConfigurations`) とホスト別の差分は `dot_config/home-manager/flake.nix` を参照してください。
- ホストや構成を追加するときは、`dot_config/home-manager/flake.nix` に構成を足し、このファイルの内容が実態と合っているか確認します。

## パッケージの参照方法

チャンネルは 1 つの `pkgs` に集約されています (overlay は `dot_config/home-manager/flake.nix`)。

| 参照 | 提供元 |
|---|---|
| `pkgs.<name>` | nixpkgs `nixos-26.11` (**既定**) |
| `pkgs.unstable.<name>` | nixpkgs-unstable |
| `pkgs.llm-agents.<name>` | `llm-agents.nix` (`claude-code`、`copilot-language-server` などの AI バイナリ) |
| `pkgs.mcp-servers.<name>` / `pkgs.mcp-hub` | MCP サーバー関連 |
| `pkgs.local.<name>` | `dot_config/home-manager/pkgs/` のカスタムパッケージ |

- **既定は常に `pkgs` を使います。** ユーザーが unstable を明示したとき、または `pkgs` にないときだけ `pkgs.unstable` を使います。
- `llm-agents.nix` と `dot_config/home-manager/pkgs/` のパッケージは、`pkgs` や `pkgs.unstable` に存在しません。上の名前空間で参照します。
- `dot_config/home-manager/pkgs/` に追加したパッケージは、`dot_config/home-manager/flake.nix` の overlay の `local` に登録しないと参照できません (`wallpapers` は `dot_config/home-manager/pkgs/wallpapers/*.nix` を自動で読み込みます)。
- バイナリキャッシュは flake の `nixConfig` ではなく `dot_config/nix/nix.conf` に設定します (`nix shell` などにも効かせるためです)。
  キャッシュにないパッケージ (特に `llm-agents.nix`) はソースからビルドされ、時間がかかります。

## 自動 switch

`chezmoi apply` が `.chezmoiscripts/run_onchange_after_home-manager-switch.sh.tmpl` を通じて自動で Home Manager を switch します。
`dot_config/home-manager/` 配下または Neovim の依存宣言に変更があったときだけ再実行されます (実装の詳細は同スクリプトを参照してください)。

## AI エージェントの設定 (`dot_config/home-manager/modules/ai/`)

- 全エージェント共通のグローバル指示 (`~/.claude/CLAUDE.md`、`~/.config/opencode/AGENTS.md` など) は、`dot_config/home-manager/modules/ai/sections/NN-<名前>.md` を `default.nix` の `mkContext` が連結して生成します。
  生成物は Nix ストアにあるため直接編集せず、`sections/` を編集してください。どのエージェントにどのセクションを入れるかは `dot_config/home-manager/modules/ai/default.nix` を参照してください。
- スキルは `dot_config/home-manager/modules/ai/skills/local/` (このリポジトリのもの) と、`dot_config/home-manager/modules/ai/npins/` で固定した外部ソース (`hm skills` で更新) から取り込みます。
- MCP サーバー (`programs.mcp`、`mcp-servers.programs`) もここで宣言します。
- このリポジトリの `AGENTS.md` (プロジェクト指示) と、グローバル指示 (`sections/`) は別物です。混同しないでください。

## 整形

Nix のコードは `dot_config/home-manager/` で `nix fmt` (`nixfmt-tree`) を実行して整形します。
