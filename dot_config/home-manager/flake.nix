{
  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixos-26.11";
    nixpkgs-unstable.url = "github:nixos/nixpkgs/nixos-unstable";

    home-manager = {
      url = "github:nix-community/home-manager";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    flake-parts.follows = "llm-agents/flake-parts";

    llm-agents.url = "github:numtide/llm-agents.nix";

    mcp-servers.url = "github:natsukium/mcp-servers-nix";

    # Do not follow nixpkgs: qmd's node_modules is a fixed-output derivation (sensitive to the bun version)
    qmd.url = "github:tobi/qmd";

    mcp-hub = {
      url = "github:ravitemer/mcp-hub";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.flake-parts.follows = "flake-parts";
    };
  };

  outputs =
    {
      nixpkgs,
      nixpkgs-unstable,
      home-manager,
      llm-agents,
      mcp-servers,
      mcp-hub,
      qmd,
      ...
    }:
    let
      system = "x86_64-linux";

      pkgs = import nixpkgs {
        inherit system;
        overlays = [
          (final: prev: {
            unstable = import nixpkgs-unstable {
              inherit system;
              config = prev.config;
            };
            llm-agents = llm-agents.packages.${system};
            mcp-servers = mcp-servers.packages.${system};
            mcp-hub = mcp-hub.packages.${system};
            local = {
              qmd = prev.callPackage ./pkgs/qmd/package.nix { qmd = qmd.packages.${system}.default; };
              vscode-css-language-server = prev.callPackage ./pkgs/vscode-css-language-server/package.nix { };
              gtk-css-language-server = prev.callPackage ./pkgs/gtk-css-language-server/package.nix { };
              shuck = prev.callPackage ./pkgs/shuck/package.nix { };
              speedia-v2500-app = prev.callPackage ./pkgs/speedia-v2500-app/package.nix { };
              catppuccin-openbox = prev.callPackage ./pkgs/catppuccin-openbox/package.nix { };
              # Patches target labwc/wlroots 0.20.2
              nestwm = prev.callPackage ./pkgs/nestwm/package.nix {
                inherit (final.unstable) labwc wlroots_0_20;
              };
              proto = prev.callPackage ./pkgs/proto/package.nix { package = final.unstable.proto; };
              wallpapers =
                let
                  wallpaperDir = ./pkgs/wallpapers;
                  files = builtins.readDir wallpaperDir;
                in
                prev.lib.pipe files [
                  (prev.lib.filterAttrs (name: type: type == "regular" && prev.lib.hasSuffix ".nix" name))
                  builtins.attrNames
                  (map (name: prev.callPackage (wallpaperDir + "/${name}") { }))
                ];
              texlive = prev.texliveSmall.withPackages (ps: [
                ps.collection-latexextra
                ps.collection-fontsrecommended
                ps.collection-langjapanese
                ps.tikz-cd
                ps.circuitikz
                ps.siunitx
                ps.biber
                ps.latexmk
              ]);
            };
          })
        ];
      };

      agent = {
        mcps = mcp-servers;
      };

      findNixFiles =
        dir:
        pkgs.lib.pipe (builtins.readDir dir) [
          (pkgs.lib.filterAttrs (name: type: type == "regular" && pkgs.lib.hasSuffix ".nix" name))
          (pkgs.lib.mapAttrsToList (name: _: dir + "/${name}"))
        ];

    in
    {
      formatter.${system} = pkgs.nixfmt-tree;

      packages.${system} = pkgs.lib.filterAttrs (_: pkgs.lib.isDerivation) pkgs.local;

      homeConfigurations.lsp = home-manager.lib.homeManagerConfiguration {
        inherit pkgs;
        extraSpecialArgs = { inherit agent; };
        modules = [ ./home.nix ] ++ (findNixFiles ./profiles);
      };

      homeConfigurations."anmoti" = home-manager.lib.homeManagerConfiguration {
        inherit pkgs;
        extraSpecialArgs = { inherit agent; };
        modules = [ ./home.nix ];
      };

      homeConfigurations."anmoti@LEGION5" = home-manager.lib.homeManagerConfiguration {
        inherit pkgs;
        extraSpecialArgs = { inherit agent; };
        modules = [
          ./home.nix
          ./profiles/desktop.nix
        ];
      };

      homeConfigurations."anmoti@legion5-arch" = home-manager.lib.homeManagerConfiguration {
        inherit pkgs;
        extraSpecialArgs = { inherit agent; };
        modules = [
          ./home.nix
          ./profiles/desktop.nix
          ./modules/printer.nix
          # Keep the qmd MCP server off the NVIDIA GPU (Vulkan via Nix Mesa only).
          {
            programs.mcp.servers.qmd.env.QMD_LLAMA_GPU = "vulkan";
            home.sessionVariables.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER = "/usr/bin/cc";
          }
        ];
      };

      homeConfigurations."anmoti@thinkpad-1" = home-manager.lib.homeManagerConfiguration {
        inherit pkgs;
        extraSpecialArgs = { inherit agent; };
        modules = [
          ./home.nix
          ./profiles/desktop.nix
        ];
      };
    };
}
