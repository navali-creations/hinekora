---
"hinekora": minor
---

**Added:** Experimental Linux support for recording, Rewind, video editing, and aura mirroring.

Linux builds target 64-bit Intel/AMD PCs running Wayland, with Ubuntu 24.04 LTS as the initial build baseline. PipeWire, a working system screen-sharing picker, and XWayland are required. Desktop and graphics hardware compatibility testing is ongoing.

- **Recording preview:** Choose a window or screen through the system dialog. **Show Preview** opens a separate preview window, and **Change recording source** lets you choose again. Capture selections are remembered per capture profile when supported by the desktop.
- **Aura mirroring:** Choose a separate source for auras and keep them updating while auras are locked and the main window is hidden. Unlock auras and use **Change aura source** to switch sources.
- **Local Linux builds:** Follow the Linux setup instructions to create `.deb`, `.rpm`, or portable `.tar.gz` packages from source.
