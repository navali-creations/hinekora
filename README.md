# Hinekora

Hinekora is a gameplay recorder tailored for Path of Exile 1 and Path of Exile 2 players who want gameplay recording, quick death clips, simple replay editing, and aura overlays

---

[![Download Latest Release](https://img.shields.io/github/v/release/navali-creations/hinekora?style=for-the-badge&label=Download+Latest+Release&labelColor=211b18&color=f5e6c8)](https://github.com/navali-creations/hinekora/releases/latest)


[![Downloads](https://img.shields.io/github/downloads/navali-creations/hinekora/total?style=for-the-badge&label=Downloads&labelColor=211b18&color=f5e6c8)](https://github.com/navali-creations/hinekora/releases) [![Discord](https://img.shields.io/discord/1483030980783767666?style=for-the-badge&label=Discord&labelColor=211b18&color=f5e6c8&logo=discord&logoColor=white)](https://discord.gg/5rnWW6Mfa4)

| system | extension |
| -- | -- |
| Windows | `Hinekora-x.y.z.Setup.exe` |
| Linux x64 (experimental local builds or workflow artifacts) | `.deb`, `.rpm`, or portable `.tar.gz` |

---

## What It Does

- Records Path of Exile gameplay.
- Keeps a rewind buffer so recent moments can be saved as clips.
- Automatically saves death clips when the game log detects a death.
- Lets you trim, split, reorder, save, and copy clips from the built-in editor.
- Organizes recordings, death clips, and manual replay saves in one place.

> [!WARNING]
> Just like any software, use it at your own risk. The Aura Manager feature fall into a grey area of what is and is not allowed by GGG's Terms of Service. There is no mention of mirroring ui in ToS as of 6th Jun 2026. If you feel this information may be outdated, please create an issue. [Link to GGG Terms of Service](https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy)



- Manages aura overlays for tracking important on-screen buffs or effects.
> [!NOTE]
> Aura overlays do NOT read in game memory. It's an OBS mirrored scene, using OBS bindings. See https://github.com/aza547/noobs

### Feature overview
https://github.com/user-attachments/assets/a4b70f85-0d7f-4602-ad0a-2e07cd6988f0

### Aura showcase
https://github.com/user-attachments/assets/33c93dfc-f807-4c8f-8be3-2250461b84dc

### Editor showcase
https://github.com/user-attachments/assets/6c8fd31c-34cc-45a1-8a19-c1712730248a

### Death clip showcase
https://github.com/user-attachments/assets/6f033449-ba8f-4a0b-91c3-e66250101088

### Manual replay showcase
https://github.com/user-attachments/assets/3dcf79c6-7f53-4573-86b8-d4d75ed9ef63


## For Developers

### Experimental Linux support

The initial Linux target is a Wayland session with PipeWire, a working
`xdg-desktop-portal` backend for your desktop, and XWayland. The bundled native
libraries require glibc 2.38 or newer; Ubuntu 24.04 is the build baseline.
Older systems such as Ubuntu 22.04 and Debian 12 need rebuilt native libraries.

Select the system window/screen picker in capture settings. Show Preview opens
the OBS source in a separate window and lets you choose what to capture. The
selection is saved locally per capture profile when the desktop portal supports
restoring it. Use **Change recording source** while previewing to choose again.
Recording waits for the picker to provide a source; cancelling the picker or
stopping startup cancels that attempt.

Linux recording, replay buffering, and editor media rendering use our
[noobs fork](https://github.com/navali-creations/noobs), installed separately as
`noobs-linux`. Windows keeps the existing `noobs` dependency and runtime.
Start the packaged Linux app
through the supplied `hinekora` launcher, which configures its native libraries.

To build locally, use a Linux x64 checkout with Node.js and pnpm at the versions
listed below, plus Rust 1.96.1. On Ubuntu 24.04, install the packaging and native
runtime dependencies:

```sh
sudo apt-get update
sudo apt-get install -y build-essential rpm fakeroot libgtk-3-0t64 libnss3 \
  libasound2t64 libgbm1 libxss1 libjansson4 libpulse0 libxcb-xinput0 \
  libx11-xcb1 libgl1 libegl1 libpipewire-0.3-0 libpci3 libva2 \
  libva-drm2 libva-x11-2 libvdpau1 libglib2.0-0t64 libxcb-shape0 libxv1 \
  pipewire xdg-desktop-portal xwayland
```

Then install dependencies and the tested fork tarball before building:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm add --ignore-scripts --save-optional "noobs-linux@https://github.com/navali-creations/noobs/releases/download/v0.0.208-linux.4/noobs-0.0.208.tgz"
pnpm build:linux
```

The tested native package is available in the fork's
[experimental prerelease](https://github.com/navali-creations/noobs/releases/tag/v0.0.208-linux.4),
along with its SHA-256 checksum. The `pnpm add` step records it only in your local
checkout; Windows continues to use the original `noobs` dependency.

`pnpm build:linux` builds and verifies the app, creates `.deb` and `.rpm`
installers plus a portable `.tar.gz`, and writes them to `out/make/`. It runs
locally on Linux and does not create a GitHub release or upload anything. For
development, use `pnpm dev:linux` after the same setup.

The optional **Experimental Linux Build** workflow runs the same command on
GitHub with the tested tarball URL. It is separate from Windows CI and releases;
a failed Linux build cannot block publishing a Windows release.

Aura mirroring uses a separate browser capture stream selected through the
system window/screen picker. It keeps running while auras are locked and the
main window is hidden. Unlock auras and use **Change aura source** to select a
different window or screen. Cancelling selection does not repeatedly reopen the
permission dialog. OBS recording keeps its own capture selection.

This first build does not provide a native X11 capture backend.
Game detection uses X11/XWayland window titles, including games running under
Proton/Wine. Automated checks capture generated video through a real desktop
portal in an isolated Sway session, including concurrent OBS recording and aura
mirroring and the native preview lifecycle. GNOME, KDE, permission dialogs, and
capture on physical Linux hardware still need testing. macOS process detection
is included, but macOS recording does not have a native runtime yet.

### Requirements

- Node.js 24.23.0 or newer within 24.x (see `.nvmrc`)
- pnpm 12.26.0 (see `packageManager` in `package.json`)

### Commands

- `pnpm install`
- `pnpm dev` launches the Electron desktop app
- `pnpm check` runs formatting and lint checks
- `pnpm test` runs the main and renderer test suites
- `pnpm build` packages the Electron app
- `pnpm build:linux` creates experimental Linux installers and a portable archive locally

## Attributions

Special thanks to the following projects and people whose work made this project possible or served as inspiration:

- [OBS Project](https://github.com/obsproject) - for the recording infrastructure
- [Warcraft Recorder](https://warcraftrecorder.com/) - Hinekora is inspired by this project
- [Alex, the creator of Warcraft Recorder, and the maintainers of the noobs package](https://github.com/aza547/noobs) - for their work

## Legal Notice

Hinekora is an independent, community-developed open-source project.

This project is not affiliated with, endorsed by, or sponsored by Grinding Gear Games. Path of Exile and all related names, assets, and trademarks are the property of Grinding Gear Games.

This project does not include or distribute any proprietary game assets.
