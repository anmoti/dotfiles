# chezmoi

chezmoi 管理のファイルを追加・削除・テンプレート化するとき、および chezmoi と Home Manager の分担を決めるときの規約です。

## chezmoi と Home Manager の役割分担

- **chezmoi**: Windows でも動かす必要があるため使っています。Windows でも動くソフトの設定ファイルは、Home Manager ではなく chezmoi で管理します。
- **Home Manager**: 複数マシンで依存バイナリを手動インストールする手間を避けるために使っています。原則としてバイナリ (LSP、CLI ツールなど) だけを管理し、設定ファイルは chezmoi に置きます。
  Neovim プラグインのようなアプリ内プラグインは、アプリ自身のプラグインマネージャ (lazy.nvim) に任せます。
- 例外: Linux 専用で、Nix のモジュールが設定まで生成するものは Home Manager で設定します。
  設定を Home Manager 側に置く前に、そのソフトを Windows で使わないことを確認してください。
  ただし `pi` の拡張 (`dot_config/pi/agent/extensions/`) は、編集後に Home Manager の switch を挟まず `/reload` で試せるよう chezmoi 側に置きます。

## Windows

`.chezmoiignore` は Windows では全ファイルを無視します (`**`)。現状、Windows には何も適用されません。
Windows 対応の作業を頼まれたら、先に方針をユーザーに確認してください。

## テンプレートとデータ

- `.chezmoidata.toml` に、git と jj で共通のユーザー情報 (`identity`、`ssh_signing`) があります。`dot_config/git/config.tmpl` と `dot_config/jj/config.toml.tmpl` が参照するため、値を変えるときはここだけを直します。
- `.chezmoitemplates/` は、実機の設定を保ったまま管理キーだけを上書きする動的 JSON のテンプレート部品です。
- `.chezmoiignore` で除外する対象は同ファイルを参照してください。`hypr/local.lua` はマシン固有の上書き用で、存在するときだけ読み込まれるため除外しています。
- `.chezmoiremove.tmpl` は、先頭の `$prune` に書いたソースのディレクトリについて、適用先にあってソースに無い項目を適用時に削除します (`chezmoi status` にも削除として出ます)。
  ディレクトリ内のファイルを自動走査して読み込む設定は、ソースから消した古いファイルが適用先に残ると意図せず読み込まれてしまいます。ソースと適用先を一致させる必要があるディレクトリを `$prune` に入れます (ローカル専用の未管理ファイルやアプリが生成するファイルが混ざるディレクトリには入れません)。
  `run_` スクリプトや `.chezmoiexternal` で置くファイルは `$prune` 配下に置きません (管理しているファイルを削除対象にしてしまいます)。Windows での動作は確認していません。
- `.chezmoi.toml.tmpl` (`~/.config/chezmoi/chezmoi.toml` の元) を変更したら、各ホストで `chezmoi init` を実行します。実行しないと、`chezmoi apply` が設定テンプレートの変更を知らせます。
- テンプレートを変えたら、`chezmoi cat <適用先のファイル>` で結果を確認し、`chezmoi diff` で既存ファイルとの差分を確認します。

## スクリプトの注意点

- `.chezmoiscripts/` の `run_onchange_*` スクリプトは内容が変わったときだけ実行されます。個別の実行条件やスキップ条件は各スクリプトのコメントを参照してください (Home Manager の自動 switch は `docs/home-manager.md`)。

## 手動での設置が必要なもの

`dot_config/udev/` のルールは、root で `/etc/udev/rules.d/` に設置します (`README.md` の手順はシンボリックリンク)。chezmoi は適用しません。
