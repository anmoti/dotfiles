{
  lib,
  stdenv,
  fetchFromGitHub,
  fetchPnpmDeps,
  makeBinaryWrapper,
  nodejs,
  pnpm_12,
  pnpmConfigHook,
  typescript,
}:

stdenv.mkDerivation (finalAttrs: {
  pname = "vscode-css-languageserver";
  version = "1.149.0";

  src = fetchFromGitHub {
    owner = "microsoft";
    repo = "vscode";
    tag = finalAttrs.version;
    hash = "sha256-tike1fwusHJ6NMpcrMZwekfKCDeZqiIUW5HMoZYffGM=";
  };

  pnpmWorkspaces = [ "vscode-css-languageserver" ];
  # .pnpmfile.mjs imports build/npm/pnpm/nativeBuildEnv.ts, which is not needed for this package
  pnpmInstallFlags = [ "--ignore-pnpmfile" ];

  pnpmDeps = fetchPnpmDeps {
    inherit (finalAttrs)
      pname
      version
      src
      pnpmWorkspaces
      pnpmInstallFlags
      ;
    pnpm = pnpm_12;
    fetcherVersion = 5;
    hash = "sha256-X9w0CEDV86ael3VbZryaowB4QdWsBkwYFd+hskdw47Q=";
  };

  nativeBuildInputs = [
    makeBinaryWrapper
    nodejs
    pnpm_12
    pnpmConfigHook
    typescript
  ];

  buildPhase = ''
    runHook preBuild
    (cd extensions/css-language-features/server && tsc -p .)
    runHook postBuild
  '';

  # `pnpm deploy` needs the registry metadata, which is not available in the sandbox.
  # Instead, copy only the production dependency closure of the virtual store (node_modules/.pnpm),
  # keeping its relative symlinks intact.
  installPhase = ''
    runHook preInstall
    dest=$out/lib/vscode-css-languageserver
    server=extensions/css-language-features/server
    store=$PWD/node_modules/.pnpm
    mkdir -p $dest/node_modules/.pnpm
    cp -a $server/package.json $server/out $dest/

    declare -A seen
    visit() {
      local id=$1 l
      [[ -n "''${seen[$id]-}" ]] && return
      seen[$id]=1
      cp -a "$store/$id" $dest/node_modules/.pnpm/
      for l in $store/$id/node_modules/* $store/$id/node_modules/@*/*; do
        [[ -L $l ]] || continue
        l=$(realpath "$l")
        l=''${l#$store/}
        visit "''${l%%/*}"
      done
    }

    for d in $(node -p "Object.keys(require('./$server/package.json').dependencies).join(' ')"); do
      target=$(realpath $server/node_modules/$d)
      target=''${target#$store/}
      visit "''${target%%/*}"
      mkdir -p $(dirname $dest/node_modules/$d)
      ln -s "$(realpath --relative-to=$(dirname $dest/node_modules/$d) $dest/node_modules/.pnpm/$target)" $dest/node_modules/$d
    done

    makeBinaryWrapper ${nodejs}/bin/node $out/bin/vscode-css-languageserver \
      --add-flags $dest/out/node/cssServerMain.js
    ln -s $out/bin/vscode-css-languageserver $out/bin/vscode-css-language-server
    runHook postInstall
  '';

  meta = {
    description = "CSS language server";
    homepage = "https://github.com/microsoft/vscode/tree/${finalAttrs.src.tag}/extensions/css-language-features/server";
    license = lib.licenses.mit;
    mainProgram = "vscode-css-languageserver";
  };
})
