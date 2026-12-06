# Neovim (`dot_config/nvim/`)

プラグインマネージャは lazy.nvim です。

## プラグインの配置

- プラグインは `lua/plugins/` 配下にカテゴリ別 (`theme/`、`ui/`、`util/`、`lang/`、`ai/`) で置きます。
  各カテゴリに、平置きのローダーファイル (例: `lang.lua`) と、プラグインごとのファイルを置くサブディレクトリ (例: `lang/`) があります。
  `lua/configs/lazy.lua` がこれらを import します。
- 新しいプラグインは、サブディレクトリに個別のファイル (例: `lang/foo.lua`) として追加します。
- `common.lua` (と `common/`) は、他のプラグインから依存としてだけ使うプラグイン専用です。
- プラグインを無効にするには、そのカテゴリの `disabled/` サブディレクトリにファイルを移します (例: `lang/disabled/tex.lua`)。
  lazy.nvim は `init.lua` のないディレクトリに入らず、`neovim-deps.nix.tmpl` も 1 階層しか glob しないため、プラグインも Nix の依存も読み込まれません。有効に戻すときはファイルを戻します。
- コア設定は `lua/configs/` にあります。
- プラグインへのパッチは `patches/` に置き、`plugins/util/lazy-patcher.lua` (lazy-patcher.nvim) が適用します。

## Nix で入れたパッケージの保持

lazy.nvim は既定で rtp をリセットします。Nix で入れた rtp パッケージ (treesitter パーサーなど) は、`performance.rtp.paths` で保持しています。
`packpath` の `pack/*/start/*` を全て glob したものです (`lua/configs/lazy.lua`)。

## 外部コマンド (LSP、フォーマッタなど) の依存宣言

Neovim は、`modules/neovim.nix` の `extraWrapperArgs` で `$PATH` を、明示的に宣言したバイナリだけに絞ります (元の `$PATH` は `$HOST_PATH` に保存されます)。
システムにインストールしたバイナリは Neovim から見えません。

- 依存するコマンドは、それを使う Lua ファイルの中に `{ "<コマンド名>", nix = "<パッケージ名>" }` の形で宣言します (例: `{ "buf", nix = "buf" }`)。
  対象は `lua/configs/*.lua`、`lua/plugins/*.lua`、`lua/plugins/*/*.lua` です。
  `pkgs` に無いものは `nix = "llm-agents.copilot-language-server"` や `nix = "local.texlive"` のように、`docs/home-manager.md` の名前空間を付けます。
- `modules/neovim-deps.nix.tmpl` が、これらの宣言を chezmoi のテンプレートで集めて `neovim-deps.nix` を生成します。生成物は直接編集せず、宣言は Lua 側に書きます。
- `modules/neovim.nix` 自体に書くのは、ほぼ全プラグインに共通する基本のバイナリ (`git`、`proto`、`wl-clipboard` など) と Python パッケージだけです。
- Neovim 専用のバイナリは、`home.packages` ではなく、`extraWrapperArgs` の PATH のリストに足します。シェルには出さず、Neovim の中だけで使うためです。
- 宣言を追加・変更したら、Home Manager の switch が再実行されます (`docs/home-manager.md` の自動 switch を参照)。
