{ ... }:

{
  programs.brave = {
    enable = true;
    extensions = [
      { id = "aeblfdkhhhdcdjpifhhbdiojplfjncoa"; } # 1Password
      { id = "mcohilncbfahbmgdjkbpemcciiolgcge"; } # OKX Wallet
    ];
  };
}
