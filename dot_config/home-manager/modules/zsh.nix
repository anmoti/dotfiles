{
  config,
  lib,
  pkgs,
  ...
}:

let
  launch = pkgs.writeShellScript "launch" ''
    exec ${pkgs.python3}/bin/python -c '
    import subprocess
    import sys

    subprocess.Popen(
      sys.argv[1:],
      stdin=subprocess.DEVNULL,
      stdout=subprocess.DEVNULL,
      stderr=subprocess.DEVNULL,
      start_new_session=True,
    )
    ' "$@"
  '';
in

{
  home.packages = [
    pkgs.zsh-completions
    pkgs.local.proto
  ];

  home.sessionVariables = {
    PROTO_HOME = "${config.xdg.dataHome}/proto";
    RUSTUP_HOME = "${config.xdg.dataHome}/rustup";
    CARGO_HOME = "${config.xdg.dataHome}/cargo";
  };

  home.sessionPath = [
    "${config.xdg.dataHome}/cargo/bin"
  ];

  programs.zsh = {
    enable = true;
    autosuggestion.enable = true;
    historySubstringSearch.enable = true;
    syntaxHighlighting.enable = true;
    oh-my-zsh = {
      enable = true;
      plugins = [
        "git"
      ];
    };
    initContent = lib.mkMerge [
      (lib.mkOrder 550 ''
        fpath=(${config.xdg.configHome}/zsh/completions $fpath)
      '')
      (lib.mkOrder 1000 ''
        eval "$(proto activate zsh)"

        launch() {
          ${launch} "$@"
        }
      '')
    ];
  };

  programs.zoxide.enable = true;

  programs.direnv.enable = true;

  programs.oh-my-posh = {
    enable = true;
    package = pkgs.unstable.oh-my-posh;
    configFile = "~/.config/oh-my-posh/default.omp.yaml";
  };
}
