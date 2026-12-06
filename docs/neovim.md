# Neovim (`dot_config/nvim/`)

`dot_config/nvim/` を変更するときの規約です。プラグインマネージャは lazy.nvim です。

## プラグインの配置

- プラグインは `dot_config/nvim/lua/plugins/` 配下にカテゴリ別のサブディレクトリと平置きのローダーファイル (例: `lang.lua` と `lang/`) で置きます。新しいプラグインはサブディレクトリに個別のファイル (例: `lang/foo.lua`) として追加します。
- `dot_config/nvim/lua/plugins/common.lua` (と `common/`) は、他のプラグインから依存としてだけ使うプラグイン専用です。
- プラグインを無効にするには、そのカテゴリの `disabled/` サブディレクトリにファイルを移します (例: `dot_config/nvim/lua/plugins/lang/disabled/tex.lua`)。
  lazy.nvim は `init.lua` のないディレクトリに入らず、`neovim-deps.nix.tmpl` も 1 階層しか glob しないため、プラグインも Nix の依存も読み込まれません。有効に戻すときはファイルを戻します。
- コア設定は `dot_config/nvim/lua/configs/`、プラグインへのパッチは `dot_config/nvim/patches/` に置きます (パッチは `dot_config/nvim/lua/plugins/util/lazy-patcher.lua` が適用します)。

## 外部コマンド (LSP、フォーマッタなど) の依存宣言

Neovim は、`dot_config/home-manager/modules/neovim.nix` の `extraWrapperArgs` で `$PATH` を明示的に宣言したバイナリだけに絞ります (元の `$PATH` は `$HOST_PATH` に保存されます)。
システムにインストールしたバイナリは Neovim から見えません。

- 依存するコマンドは、それを使う Lua ファイルの中に `{ "<コマンド名>", nix = "<パッケージ名>" }` の形で宣言します (例: `{ "buf", nix = "buf" }`)。
  対象は `dot_config/nvim/lua/configs/*.lua`、`dot_config/nvim/lua/plugins/*.lua`、`dot_config/nvim/lua/plugins/*/*.lua` です。
  `pkgs` に無いものは `nix = "llm-agents.copilot-language-server"` や `nix = "local.texlive"` のように、`docs/home-manager.md` の名前空間を付けます。
- `dot_config/home-manager/modules/neovim-deps.nix.tmpl` がこれらの宣言を集めて `neovim-deps.nix` を生成します。生成物は直接編集せず、宣言は Lua 側に書きます。
- `dot_config/home-manager/modules/neovim.nix` 自体に書くのは、ほぼ全プラグインに共通する基本のバイナリ (`git`、`proto`、`wl-clipboard` など) と Python パッケージだけです。
- Neovim 専用のバイナリは、`home.packages` ではなく、`extraWrapperArgs` の PATH のリストに足します。シェルには出さず、Neovim の中だけで使うためです。
- 宣言を追加・変更したら、Home Manager の switch が再実行されます (`docs/home-manager.md` の自動 switch を参照)。
