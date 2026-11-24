local deps = {
  bin = {
    { "tinymist", nix = "tinymist" },
    { "websocat", nix = "websocat" }, -- typst-preview.nvim
    { "xdg-open", nix = "xdg-utils" }, -- typst-preview.nvim opens the browser
    { "setsid", nix = "util-linux" }, -- keep the browser alive after Nvim exits
  },
}

if not require("utils.guard").check(deps) then
  return {}
end

-- Open the preview as a page-only window (Chromium app mode) with a browser found in the host PATH
-- (Nvim's own PATH is restricted); fall back to xdg-open. Returns a format string for the plugin's `%s` (URL).
-- The redirects keep the browser's stderr out of Nvim (the plugin prints it as an error);
-- `setsid -f` keeps the browser alive after Nvim exits.
local function open_cmd()
  local dirs = vim.split(vim.env.HOST_PATH or vim.env.PATH or "", ":", { plain = true, trimempty = true })
  for _, name in ipairs({ "google-chrome-stable", "google-chrome", "brave" }) do
    for _, dir in ipairs(dirs) do
      local bin = dir .. "/" .. name
      if vim.fn.executable(bin) == 1 then
        return string.format("setsid -f %s --app=%%s >/dev/null 2>&1 </dev/null", vim.fn.shellescape(bin))
      end
    end
  end
  return "setsid -f xdg-open %s >/dev/null 2>&1 </dev/null"
end

---@module "lazy"
---@type LazySpec
return {
  {
    "neovim/nvim-lspconfig",
    opts = {
      servers = {
        tinymist = {
          inlay_hints = false,
        },
      },
    },
  },
  {
    "chomosuke/typst-preview.nvim",
    ft = "typst",
    opts = function()
      return {
        open_cmd = open_cmd(),
        -- typst-preview.nvim spawns `tinymist preview` directly without the LSP's `x-preview` input
        extra_args = { "--input=x-preview=true" },
        -- Use the Nix-provided binaries instead of the plugin's own download
        dependencies_bin = {
          tinymist = "tinymist",
          websocat = "websocat",
        },
      }
    end,
  },
}
