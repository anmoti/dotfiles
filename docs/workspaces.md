# jj workspace の運用

実験的な変更を `main` に混ぜないよう、変更ごとに専用の jj workspace で開発します。

## ルートの扱い

- リポジトリのルート (`~/.local/share/chezmoi`。`.git` と `.jj` がある場所) は chezmoi の sourceDir で、`chezmoi apply` が書き込む状態そのものです。
- 作業コピーは通常 `main` ですが、ホスト固有の bookmark (例: `legion5-arch`) とのマージの上にあることがあります。推測せず `jj log -r @` で確認してください。
- ルートはユーザーが手で操作します (`hm update`、`chezmoi add` / `re-add`、上流に出す変更のコミット)。エージェントは編集しません。
- workspace の一覧は `jj workspace list` で確認します。`dotfiles` は `main` を基点にした作業用 workspace です。

## workspace の作り方

```sh
cd ~/.local/share/chezmoi
jj workspace add --colocate --name <名前> ~/wip/git/github.com/anmoti/dotfiles-<名前> -r <基点>
```

- `<基点>` は、作業の対象を含む bookmark です。新規の機能なら `main`、既存の bookmark の続きならその bookmark を指定します。
  基点を間違えると、必要なファイルが無い状態から始まります (`main` には無いファイルを触る作業など)。作る前に、必要なファイルが基点に存在するかを確認してください。
- すでに workspace がある bookmark の続きは、その workspace の中で `jj new <bookmark>` を使います。

## workspace の片付け

- 不要になった workspace は `jj workspace remove <名前>` で片付けます。jj の登録と、ディレクトリ内のファイルが一緒に消えます。
- `jj workspace forget` は使いません。jj の登録を外すだけでディレクトリが残り、ユーザーはそのディレクトリを削除しないためです。
- `remove` はファイルを消すので、先に `jj st` と `jj diff --stat` で、未コミットの変更が残っていないかを確認します。
- 他の workspace にある未コミットの変更は意図的なものです。自分で作っていない workspace は片付けません。
- 基点を変えたいだけなら、既存の workspace で `jj new <bookmark>` を使います。

## 適用と追随

- `chezmoi apply` は、ルートにチェックアウトされている内容をそのまま適用します。
- 特定の workspace だけを試すときは `chezmoi --source <workspace のパス> apply` を使います。
- `~/.config/chezmoi/chezmoi.toml` はマシン固有で、このリポジトリでは管理しません。`sourceDir` は既定のままにし、更新コマンドだけを上書きします。

  ```toml
  # `chezmoi update` は、fetch して作業コピーを main に移す
  [update]
  command = "sh"
  args = ["-c", "jj git fetch && jj new main"]
  ```

- `jj git fetch` を手で実行したときは、作業コピーが自動では追随しません。`jj new main` やリベースで揃えてください。
- jj はマージ時にファイルの rename を追いません。`main` でファイル名が変わったら、該当 workspace を `main` にリベースします。

## 作業後の確認

- 変更した change ID と `jj diff -r <bookmark> --stat` を確認し、報告します。
- 意図した change に変更が入っているかを、`jj diff -r <change>` で確認します。別の change に積まれていないことを確かめるためです。
- コミット (`jj describe` / `git commit`) と push は、ユーザーの指示があるときだけ行います。
