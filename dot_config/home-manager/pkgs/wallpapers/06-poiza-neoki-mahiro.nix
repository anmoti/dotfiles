{ stdenv, fetchurl }:

let
  id = "06";
  ext = "jpeg";
in
stdenv.mkDerivation {
  name = "${id}";
  pname = "${id}-poiza-neoki-mahiro";

  src = fetchurl {
    # Source:
    # https://www.pixiv.net/artworks/106859507
    # https://x.com/tanpoiza/status/1639983123856494592
    # X version (re-encoded by X, Q85): sha256-D6xDqcxMMKSyEC2kVKYPBoLbqrcmTCigrMEEDJbOz8Y=
    url = "https://i.pximg.net/img-original/img/2023/04/04/17/26/35/106859507_p0.jpg";
    hash = "sha256-/HJumvcUKqGV2xTLs/fz6ClZoINx3dEuSVsLPHbeUsQ=";
    # i.pximg.net requires a pixiv.net Referer
    curlOpts = "-e https://www.pixiv.net/";
  };

  dontUnpack = true;

  installPhase = ''
    install -Dm0644 $src $out/share/wallpapers/${id}.${ext}
  '';

  passthru = {
    inherit id ext;
    filename = "${id}.${ext}";
  };
}
