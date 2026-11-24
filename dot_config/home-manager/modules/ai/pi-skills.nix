{
  config,
  options,
  lib,
  pkgs,
  ...
}:

# Declared type-only so it merges with an upstream declaration once added to Home Manager.
let
  cfg = config.programs.pi-coding-agent;

  # Declared by Home Manager too
  upstreamHasSkills = lib.length options.programs.pi-coding-agent.skills.declarations > 1;

  normalizeSkill =
    source:
    pkgs.runCommandLocal "pi-coding-agent-skill" { } ''
      source=${lib.escapeShellArg (toString source)}
      if [[ -d "$source" ]]; then
        ln -s "$source" "$out"
      elif [[ -f "$source" ]]; then
        mkdir "$out"
        ln -s "$source" "$out/SKILL.md"
      else
        echo "Pi skill source must be a file or directory: $source" >&2
        exit 1
      fi
    '';

  skillFiles =
    if lib.isPath cfg.skills || lib.hm.strings.isPathLike cfg.skills then
      {
        "${cfg.configDir}/skills" = {
          source = cfg.skills;
          recursive = true;
        };
      }
    else
      lib.mapAttrs' (
        name: content:
        if lib.isPath content && lib.pathIsDirectory content then
          lib.nameValuePair "${cfg.configDir}/skills/${name}" {
            source = content;
            recursive = true;
          }
        else if lib.hm.strings.isPathLike content && !lib.isPath content then
          lib.nameValuePair "${cfg.configDir}/skills/${name}" {
            source = normalizeSkill content;
            recursive = true;
          }
        else
          lib.nameValuePair "${cfg.configDir}/skills/${name}/SKILL.md" (
            if lib.hm.strings.isPathLike content then { source = content; } else { text = content; }
          )
      ) cfg.skills;
in
{
  options.programs.pi-coding-agent.skills = lib.mkOption {
    type = with lib.types; either (attrsOf (either lines path)) path;
  };

  config = lib.mkMerge [
    { programs.pi-coding-agent.skills = lib.mkDefault { }; }

    (lib.mkIf upstreamHasSkills {
      warnings = [
        ''
          Home Manager now declares programs.pi-coding-agent.skills itself.
          Delete modules/ai/pi-skills.nix and its entry in modules/ai/default.nix imports.
        ''
      ];
    })

    (lib.mkIf (!upstreamHasSkills && cfg.enable && cfg.skills != { }) {
      home.file = skillFiles;
    })
  ];
}
