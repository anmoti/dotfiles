{
  config,
  options,
  lib,
  pkgs,
  ...
}:

# Backport of https://github.com/nix-community/home-manager/pull/10067
# Declared type-only so it merges with the upstream declaration once merged.
let
  cfg = config.programs.pi-coding-agent;
  jsonFormat = pkgs.formats.json { };

  # Declared by Home Manager too
  upstreamHasMcp = lib.length options.programs.pi-coding-agent.enableMcpIntegration.declarations > 1;

  mcpServers = lib.optionalAttrs (cfg.enableMcpIntegration && config.programs.mcp.enable) (
    lib.mapAttrs (
      name: server:
      lib.hm.mcp.transformMcpServer {
        inherit server;
        extraTransforms = [
          (lib.hm.mcp.wrapEnvFilesCommand { inherit pkgs name; })
        ];
      }
    ) config.programs.mcp.servers
  );
in
{
  options.programs.pi-coding-agent.enableMcpIntegration = lib.mkOption {
    type = lib.types.bool;
  };

  config = lib.mkMerge [
    { programs.pi-coding-agent.enableMcpIntegration = lib.mkDefault false; }

    (lib.mkIf upstreamHasMcp {
      warnings = [
        ''
          Home Manager now declares programs.pi-coding-agent.enableMcpIntegration itself
          (nix-community/home-manager#10067 was merged).
          Delete modules/ai/pi-mcp.nix and its entry in modules/ai/default.nix imports.
        ''
      ];
    })

    (lib.mkIf (!upstreamHasMcp && cfg.enable && mcpServers != { }) {
      home.file."${cfg.configDir}/mcp.json".source = jsonFormat.generate "pi-coding-agent-mcp.json" {
        inherit mcpServers;
      };
    })
  ];
}
