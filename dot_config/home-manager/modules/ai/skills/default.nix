{ pkgs, lib }:

let
  # Pinned by npins (`hm skills` updates ../npins/sources.json).
  pins = import ../npins;

  # Each direct subdirectory of dir is one skill: name -> path.
  skillsIn =
    dir:
    lib.mapAttrs (name: _: "${dir}/${name}") (
      lib.filterAttrs (_: type: type == "directory") (builtins.readDir dir)
    );

  # Use yomiyasu's skills/ subdirectory rather than its root: tests/ etc. also contain SKILL.md.
  #
  # lufox's SKILL.md prefixes its bundled script paths with Claude Code's
  # ${CLAUDE_SKILL_DIR}/. Drop the prefix so the paths stay relative to the skill directory.
  jujutsuWorkflow = pkgs.runCommand "jujutsu-workflow-skill" { } ''
    cp -r ${pins.jujutsu-workflow-skill}/skills/jujutsu-workflow $out
    chmod -R u+w $out
    substituteInPlace $out/SKILL.md \
      $out/references/git-interop.md \
      $out/references/pr-handoff.md \
      --replace-fail "\$""{CLAUDE_SKILL_DIR}/" ""
  '';
in
skillsIn ./local
// skillsIn "${pins.yomiyasu}/skills"
// {
  jujutsu-workflow = "${jujutsuWorkflow}";
}
