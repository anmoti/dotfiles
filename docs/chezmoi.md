# chezmoi

## chezmoi と Home Manager の役割分担

- **chezmoi**: Windows でも動かす必要があるため使っています。Windows でも動くソフトの設定ファイルは、Home Manager ではなく chezmoi で管理します。
- **Home Manager**: 複数マシンで依存バイナリを手動インストールする手間を避けるために使っています。原則としてバイナリ (LSP、CLI ツールなど) だけを管理し、設定ファイルは chezmoi に置きます。
  Neovim プラグインのようなアプリ内プラグインは、アプリ自身のプラグインマネージャ (lazy.nvim) に任せます。
- 例外: Linux 専用で、Nix のモジュールが設定まで生成するものは Home Manager で設定します。
  現状は zsh、AI エージェント (`modules/ai/`)、fcitx5、ポインタカーソル、quickshell、Brave などです。
  設定を Home Manager 側に置く前に、そのソフトを Windows で使わないことを確認してください。

## Windows

`.chezmoiignore` は Windows では全ファイルを無視します (`**`)。現状、Windows には何も適用されません。
Windows 対応の作業を頼まれたら、先に方針をユーザーに確認してください。

## 命名規則

- `dot_` プレフィックス → ホームの `.` (例: `dot_config/` → `~/.config/`)
- `executable_` → 適用時に chmod +x
- `private_` → 適用時に chmod 600
- `.tmpl` サフィックス → Go テンプレート (`.chezmoi.homeDir`、`.chezmoi.os` などが使える)
- `run_onchange_after_*.sh.tmpl` → スクリプト自体の内容が変わったときだけ実行される
- `run_after_*.sh` → `chezmoi apply` のたびに実行される

## テンプレートとデータ

- `.chezmoidata.toml` に、git と jj で共通のユーザー情報 (`identity`、`ssh_signing`) があります。`dot_config/git/config.tmpl` と `dot_config/jj/config.toml.tmpl` が参照します。値を変えるときは、ここだけを直します。
- `.chezmoitemplates/` は、実機の設定を保ったまま管理キーだけを上書きする動的 JSON のテンプレート部品です。
- 秘密情報 (例: WakaTime の API キー) は `doppler` テンプレート関数で適用時に取得します。リポジトリに平文で置きません。
- `.chezmoiignore` は `README.md`、`AGENTS.md`、`docs/`、`hypr/local.lua` を除外します。`hypr/local.lua` はマシン固有の上書き用で、`hyprland.lua` が存在するときだけ読み込みます。
- `.chezmoiremove.tmpl` は、先頭の `$prune` に書いたソースのディレクトリ (現状は `dot_config/home-manager/`) について、適用先にあって、ソースに無い項目を、適用時に削除します。`chezmoi status` にも、削除として出ます。
  テンプレート関数 (`glob` など) だけで書いてあり、シェルに依存しません。Windows での動作は、確認していません。
  Nix の `readDir` が、ソースから消した古いファイルを拾うのを防ぐためです。`exact_` をディレクトリごとに付けると、ソースの名前が変わり、nixd が相対パスを評価できなくなるので使いません。
  ソースの名前は、`dot_`、属性の接頭辞 (`exact_`、`private_`、`executable_` など)、`.tmpl` と `.literal` の接尾辞を外して、適用先の名前に直します。これ以外の名前の規則 (`run_` のスクリプト、`.chezmoiexternal` で置くファイルなど) は扱わないので、`$prune` の配下には置きません。置くと、管理しているファイルを削除対象にします。
- `.chezmoi.toml.tmpl` は、`~/.config/chezmoi/chezmoi.toml` の元です。`chezmoi init` が生成します。名前は、chezmoi が設定ファイルのテンプレートとして探す `.chezmoi.<形式>.tmpl` の規則で、中身は、テンプレート構文のない TOML です。
  `lessInteractive = true` は、chezmoi が書いたことのない既存の対象も、適用前に確認するための設定です。ソースから消したファイルの削除 (`.chezmoiremove.tmpl`) も、確認の対象になります。既定では、chezmoi が前回書いた内容を、手で変えたファイルしか、確認されません。
  変更したら、各ホストで `chezmoi init` を実行します。実行しないと、`chezmoi apply` が、設定ファイルのテンプレートが変わったと知らせます。
- テンプレートを変えたら、`chezmoi cat <適用先のファイル>` で結果を確認し、`chezmoi diff` で既存ファイルとの差分を確認します。

## スクリプトの注意点

- `.chezmoiscripts/run_onchange_after_ucsi-dkms.sh.tmpl` は、`dot_config/ucsi-dkms` と `/usr/src/ucsi-*` のハッシュを埋め込み、変化したときだけ DKMS を再ビルドします。NixOS、カーネル 6.11 未満、dkms 未インストールの環境ではスキップします。
- Home Manager の switch スクリプトは `docs/home-manager.md` を参照してください。

## 手動での設置が必要なもの

`dot_config/udev/` のルールは、root で `/etc/udev/rules.d/` に設置します (README の手順はシンボリックリンク)。
chezmoi は適用しません。
