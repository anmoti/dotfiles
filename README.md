# dotfiles

My dotfiles, managed with [chezmoi](https://www.chezmoi.io/).

## Environment

- **WM**: Hyprland
- **Terminal**: Kitty (Alacritty also supported)
- **Editor**: Neovim
- **Shell**: Zsh (via Home Manager)
- **Bar**: Waybar
- **Launcher**: Fuzzel
- **Notifications**: Dunst
- **Input method**: Fcitx5 (SKK)

## Required Packages

### Hyprland

```
hyprland
xdg-desktop-portal-hyprland
hyprlock
hyprpicker
```

### Bar / Notifications

```
waybar
dunst
nm-applet
```

### Terminal

```
kitty
alacritty   # secondary terminal
```

### Apps

```
1password
gvfs        # required for nemo's mount support (udisks2 integration)
fuzzel
vivaldi
```

### Screenshot / Color Picker

```
grim
slurp
satty
```

## Setup

### Home Manager (Nix)

Packages are managed with Home Manager.

```bash
# Update flake inputs + sync back to chezmoi
hm update

# Update skill sources (npins) + sync back to chezmoi
hm skills

# List installed packages
hm list
```

### chezmoi

```bash
chezmoi init https://github.com/anmoti/dotfiles.git
chezmoi apply
```

### Isolating experimental changes (jj workspace)

See `docs/workspaces.md`.

## System Configuration

### ddcutil (external monitor brightness control)

```bash
echo 'SUBSYSTEM=="i2c-dev", KERNEL=="i2c-[0-9]*", GROUP="i2c"' | sudo tee /etc/udev/rules.d/45-myi2c.rules
sudo groupadd --system i2c
sudo usermod -aG i2c $USER
```

Reference: https://www.ddcutil.com/i2c_permissions_using_group_i2c/

### udev (disable the Razer BlackWidow Elite volume dial)

```bash
sudo mkdir -p /etc/udev/rules.d/
sudo ln -sf ~/.config/udev/99-razer-ignore.rules /etc/udev/rules.d/99-razer-ignore.rules
sudo udevadm control --reload-rules
sudo udevadm trigger
```

### systemd (disable Lid Switch)

`/etc/systemd/logind.conf`

```ini
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
```

## Scripts

| Script | Description |
|---|---|
| `term` | Launch the default terminal (Kitty). `--float` opens a floating window |
| `term_alacritty` | Launch Alacritty |
| `change-brightness` | Control brightness through ddcutil + brightnessctl |
| `hm` | Home Manager wrapper (`list` / `update`) |

## Resources

- https://github.com/end-4/dots-hyprland
- https://github.com/JaKooLit/Hyprland-Dots
- https://github.com/fufexan/dotfiles
- https://github.com/MrVivekRajan/Hyprlock-Styles/
- https://github.com/D00cky/NaruMa/
- https://github.com/alpha2phi/modern-neovim
- https://github.com/numtide/llm-agents.nix
- https://github.com/natsukium/mcp-servers-nix
- https://github.com/ravitemer/mcp-hub
- https://github.com/tobi/qmd
- https://github.com/nanaism/yomiyasu
