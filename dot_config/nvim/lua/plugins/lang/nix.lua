local deps = {
  bin = {
    { "nixd", nix = "unstable.nixd" },
  },
}

if not require("utils.guard").check(deps) then
  return {}
end

---@module "lazy"
---@type LazySpec
return {
  {
    "neovim/nvim-lspconfig",
    opts = {
      servers = {
        nixd = {
          cmd_env = { NIXPKGS_ALLOW_INSECURE = "1" },
          settings = {
            nixd = {},
          },
        },
      },
    },
  },
}
