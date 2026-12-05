{ pkgs, ... }:

{
  home.username = "anmoti";
  home.homeDirectory = "/home/anmoti";
  home.stateVersion = "25.11";
  # Home Manager tracks master while nixpkgs stays on the stable channel
  home.enableNixpkgsReleaseCheck = false;

  home.sessionPath = [
    "$HOME/.local/bin"
  ];

  home.shellAliases = {
    docker = "podman";
  };

  programs.home-manager.enable = true;

  home.packages = with pkgs; [
    # CLI Deps
    doppler # chezmoi
    gh # dot_gitconfig
    fzf
    unstable.jujutsu # 更新が早く重要な機能が多いため

    # CLI Apps
    unstable.chezmoi
    docker-compose
    ghq
    lazygit
    unstable.wakatime-cli
    opentofu
  ];
}
