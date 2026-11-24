vim.api.nvim_create_autocmd("LspAttach", {
  callback = function(args)
    vim.keymap.set("n", "K", vim.lsp.buf.hover, {
      buffer = args.buf,
      desc = "Hover",
    })
    vim.keymap.set({ "n", "v" }, "<leader>la", vim.lsp.buf.code_action, {
      buffer = args.buf,
      desc = "LSP Code Action",
    })

    vim.keymap.set("n", "<leader>lr", vim.lsp.buf.rename, {
      buffer = args.buf,
      desc = "LSP Rename",
    })
  end,
})

vim.keymap.set("n", "<leader>lh", function()
  vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled({ bufnr = 0 }), { bufnr = 0 })
end, { desc = "Toggle Inlay Hints" })

vim.keymap.set('n', '<Esc>', '<cmd>nohlsearch<CR>')
