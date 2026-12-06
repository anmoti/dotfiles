# Home Manager (`dot_config/home-manager/`)

## 構成

- 構成 (`homeConfigurations`) とその組み合わせは `flake.nix` を見てください。ホスト別の構成があります (例: `anmoti@legion5-arch` は qmd MCP を NVIDIA GPU から外します)。
- `home.nix` が基本 (`modules/base.nix`、`modules/zsh.nix`) を読み込みます。
- `profiles/desktop.nix` が `modules/neovim.nix` と `modules/fonts.nix` を読み込みます。Neovim と AI エージェントのモジュール (`modules/ai/`) は、desktop プロファイルを通して入ります。
- ホストや構成を追加するときは、`flake.nix` に構成を足し、このファイルの内容が実態と合っているか確認します。

## パッケージの参照方法

チャンネルは 1 つの `pkgs` に集約されています (overlay は `flake.nix`)。

| 参照 | 提供元 |
|---|---|
| `pkgs.<name>` | nixpkgs `nixos-26.11` (**既定**) |
| `pkgs.unstable.<name>` | nixpkgs-unstable |
| `pkgs.llm-agents.<name>` | `llm-agents.nix` (`claude-code`、`copilot-language-server` などの AI バイナリ) |
| `pkgs.mcp-servers.<name>` / `pkgs.mcp-hub` | MCP サーバー関連 |
| `pkgs.local.<name>` | このリポジトリの `pkgs/` のカスタムパッケージ |

- **既定は常に `pkgs` を使います。** ユーザーが unstable を明示したとき、または `pkgs` にないときだけ `pkgs.unstable` を使います。
- `llm-agents.nix` と `pkgs/` のパッケージは、`pkgs` や `pkgs.unstable` に存在しません。上の名前空間で参照します。
- `extraSpecialArgs` で渡しているのは `agent` だけです。
- `pkgs/` に追加したパッケージは、`flake.nix` の overlay の `local` に登録しないと参照できません (`wallpapers` は `pkgs/wallpapers/*.nix` を自動で読み込みます)。
- バイナリキャッシュは、flake の `nixConfig` ではなく `dot_config/nix/nix.conf` に設定しています (`nix shell` などにも効かせるためです)。
  キャッシュにないパッケージ (特に `llm-agents.nix`) はソースからビルドされ、時間がかかります。

## 自動 switch

`.chezmoiscripts/run_onchange_after_home-manager-switch.sh.tmpl` が、`chezmoi apply` で変更を検出したときに Home Manager を switch します。

- `flake.lock` に固定した Home Manager と nixpkgs で `nix run` を実行します。ツール本体と設定のバージョンを合わせるためです。
  `root.inputs` 経由で入力を引くのは、`nixpkgs` という名前のノードが残骸の場合があるためです。
- 続けて `proto regen` を実行します。proto の shim は Nix でビルドされた `proto-shim` のコピーで、switch で proto が更新されると古くなるためです。
- chezmoi は `run_onchange_*` をスクリプト自体の内容が変わったときだけ再実行します。そのためテンプレートに、次の 2 つのハッシュをコメントとして埋め込んでいます。
  - `dot_config/home-manager/` 配下の全ファイルのハッシュ。
  - `neovim-deps.nix.tmpl` のレンダリング結果のハッシュ (Neovim 用の依存宣言が変わっても再実行するため)。

## AI エージェントの設定 (`modules/ai/`)

- 全エージェント共通のグローバル指示 (`~/.claude/CLAUDE.md`、`~/.config/opencode/AGENTS.md` など) は、`modules/ai/sections/NN-<名前>.md` を `default.nix` の `mkContext` が連結して生成します。
  生成物は Nix ストアにあるため、直接編集せず、`sections/` を編集してください。順序は `NN-` の昇順で、どのエージェントにどのセクションを入れるかは `default.nix` に書いてあります。
- スキルは `modules/ai/skills/local/` (このリポジトリのもの) と、`modules/ai/npins/` で固定した外部ソース (`hm skills` で更新) から取り込みます。
- MCP サーバー (`programs.mcp`、`mcp-servers.programs`) もここで宣言します。
- このリポジトリの `AGENTS.md` (プロジェクト指示) と、グローバル指示 (`sections/`) は別物です。混同しないでください。

## 整形

Nix のコードは flake の `formatter` (`nixfmt-tree`) で整形します (`nix fmt`)。
