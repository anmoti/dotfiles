# PAPPL printer application for the CASIO SPEEDIA V2500 (RPCS only).
# The RPCS stream writer (rpcs.c) was derived from the Windows driver; see the app source header.
{
  lib,
  stdenv,
  pkg-config,
  pappl,
  cups,
}:

stdenv.mkDerivation {
  pname = "speedia-v2500-app";
  version = "0.1";

  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./speedia-v2500-app.c
      ./rpcs.c
      ./rpcs.h
    ];
  };

  nativeBuildInputs = [ pkg-config ];
  buildInputs = [
    pappl
    cups
  ];

  buildPhase = ''
    runHook preBuild
    $CC -O2 -Wall -Wextra -o speedia-v2500-app speedia-v2500-app.c rpcs.c \
      $(pkg-config --cflags --libs pappl)
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    install -Dm755 speedia-v2500-app -t $out/bin
    runHook postInstall
  '';

  meta = {
    description = "PAPPL printer application for the CASIO SPEEDIA V2500 (RPCS)";
    platforms = lib.platforms.linux;
    mainProgram = "speedia-v2500-app";
  };
}
