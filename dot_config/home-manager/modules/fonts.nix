{ pkgs, ... }:

let
  # TeX Live のフォントは share/fonts に置かれないため、fontconfig が拾う場所へリンクする。
  # withPackages の出力は常に texmf-dist/fonts の 1 つなので、フォントごとに分けない
  mkTexliveFonts =
    texlivePackages:
    let
      texlive = pkgs.texliveInfraOnly.withPackages texlivePackages;
    in
    pkgs.runCommand "texlive-fonts" { } ''
      mkdir -p $out/share/fonts
      ln -s ${texlive.passthru.fonts} $out/share/fonts/texlive
    '';
in
{
  home.packages = with pkgs; [
    google-fonts
    noto-fonts-cjk-sans
    noto-fonts-cjk-serif
    meslo-lg
    monaspace
    hackgen-font
    hackgen-nf-font
    nerd-fonts.symbols-only
    (mkTexliveFonts (ps: [
      ps.haranoaji
      ps.haranoaji-extra
      ps.lm
      ps.lm-math
    ]))
  ];

  fonts.fontconfig = {
    enable = true;
    # LANG=en_US では CJK 漢字が KR/SC 字形に解決されるため、JP を明示する
    defaultFonts = {
      sansSerif = [
        "Noto Sans"
        "Noto Sans CJK JP"
      ];
      serif = [
        "Noto Serif"
        "Noto Serif CJK JP"
      ];
      monospace = [ "Noto Sans Mono CJK JP" ];
      emoji = [ "Noto Color Emoji" ];
    };
  };
}
