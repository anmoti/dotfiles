# CASIO SPEEDIA V2500 (RPCS only): PAPPL printer application as a user service.
{ pkgs, ... }:

{
  systemd.user.services.speedia-v2500-app = {
    Unit.Description = "PAPPL printer application for the CASIO SPEEDIA V2500";
    Service = {
      ExecStart = "${pkgs.local.speedia-v2500-app}/bin/speedia-v2500-app server -o log-file=- -o log-level=info";
      Restart = "on-failure";
    };
    Install.WantedBy = [ "default.target" ];
  };
}
