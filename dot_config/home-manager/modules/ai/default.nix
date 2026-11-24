{
  config,
  pkgs,
  lib,
  agent,
  ...
}:

let
  # sections/NN-<name>.md を { <name> = path; } にする
  sections = lib.mapAttrs' (
    file: _: lib.nameValuePair (builtins.head (builtins.match "[^-]*-(.*)\\.md" file)) ./sections/${file}
  ) (builtins.readDir ./sections);

  # sectionsのパスをファイル名(NN-)の昇順に並べ、空行区切りで連結
  mkContext =
    paths:
    lib.concatMapStringsSep "\n" (p: lib.trim (builtins.readFile p) + "\n") (
      lib.sort (a: b: baseNameOf a < baseNameOf b) paths
    );

  skills = import ./skills { inherit (pkgs) lib; };
in
{
  imports = [
    agent.mcps.homeManagerModules.default
    ./pi-mcp.nix
  ];

  # `hm skills` runs npins against modules/ai/npins.
  home.packages = [ pkgs.npins ];

  programs.mcp = {
    enable = true;

    servers = {
      qmd = {
        command = "${pkgs.local.qmd}/bin/qmd";
        args = [ "mcp" ];
      };
    };
  };

  mcp-servers.programs = {
    playwright.enable = true;
    context7 = {
      enable = true;
      passwordCommand = ''echo "TEST_KEY"'';
    };
  };

  programs.claude-code = {
    enable = true;
    package = pkgs.llm-agents.claude-code;
    enableMcpIntegration = true;
    context = mkContext (
      with sections;
      [
        header
        scope
        safety
        communication
        editing       # pythonやsedなどで書きかえようとして失敗するのを防ぐ
        git
        tools
        tools-qmd
      ]
    );
    inherit skills;
  };

  programs.opencode = {
    enable = true;
    package = pkgs.llm-agents.opencode2;
    enableMcpIntegration = true;
    context = mkContext (
      with sections;
      [
        header
        scope
        safety
        communication
        editing
        git
        heavy-tasks
        tools
        tools-qmd
      ]
    );
    inherit skills;
  };

  home.shellAliases.opencode = "opencode2";

  programs.antigravity-cli = {
    enable = true;
    package = pkgs.llm-agents.antigravity-cli;
    enableMcpIntegration = true;
    context.AGENTS = mkContext (
      with sections;
      [
        header
        scope
        safety
        communication
        git
        tools
        tools-qmd
      ]
    );
    inherit skills;
  };

  programs.pi-coding-agent = {
    enable = true;
    package = pkgs.llm-agents.pi;
    configDir = "${config.xdg.configHome}/pi/agent";
    enableMcpIntegration = true;
    context = mkContext (
      with sections;
      [
        header
        scope
        safety
        communication
        editing
        git
        heavy-tasks
        tools
        tools-qmd
      ]
    );
  };
}
