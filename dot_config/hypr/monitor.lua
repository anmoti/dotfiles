---@class Monitor
---@field scale number
---@field w number
---@field h number

local transform = {
  horizontal = 0,
  vertical = 1,
  horizontal_reverse = 2,
  vertical_reverse = 3,
  flipped_horizontal = 4,
  flipped_vertical = 5,
  flipped_horizontal_reverse = 6,
  flipped_vertical_reverse = 7,
}

hl.monitor({
  output = "",
  mode = "preferred",
  position = "auto",
  scale = "auto",
})

---@type Monitor
local legi = {
  scale = 1.60,
  w = 2560,
  h = 1440,
  x = 0,
  y = 0,
}

hl.monitor({
  output = "desc:California Institute of Technology 0x1509",
  mode = string.format("%dx%d@165.00", legi.w, legi.h),
  position = string.format("%dx%d", legi.x, legi.y),
  scale = string.format("%.02f", legi.scale),
  -- vrr = 1,
})

hl.bind("switch:on:Lid Switch", hl.dsp.dpms({ action = "off", monitor = "eDP-1" }))
hl.bind("switch:off:Lid Switch", hl.dsp.dpms({ action = "on", monitor = "eDP-1" }))

---@type Monitor
local xiao = {
  scale = 1.00,
  w = 1920,
  h = 1080,
}

hl.monitor({
  output = "desc:Xiaomi Corporation P24FBA-RAGL 5438700015282",
  mode = string.format("%dx%d@60.00", xiao.w, xiao.h),
  position = "auto-center-up",
  scale = "1.00",
  vrr = 0,
  -- transform = transform.horizontal_reverse,
})

---@type Monitor
local mobi = {
  scale = 1.20,
  w = 1920,
  h = 1080,
  x = nil,
  y = nil,
}
mobi.x = legi.x - (mobi.w / mobi.scale)
mobi.y = legi.y

hl.monitor({
  output = "desc:Invalid Vendor Codename - RTK C-1 demoset-1",
  mode = string.format("%dx%d@60.00", mobi.w, mobi.h),
  position = "auto-center-down",
  scale = "1.20",
  transform = transform.vertical_reverse
})

hl.monitor({
  output = "desc:Sharp Corporation 0x1562",
  mode = "1920x1080@59.93",
  position = "0x0",
  scale = "1.33",
})
