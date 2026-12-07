#!/bin/bash
set -euo pipefail
if [ "${HINEKORA_ISOLATED_WAYLAND_TEST:-}" != 1 ]; then
  echo 'Set HINEKORA_ISOLATED_WAYLAND_TEST=1 to run this private compositor test.' >&2
  exit 1
fi
if [ "${HINEKORA_TEST_DBUS_SESSION:-}" != 1 ]; then
  exec dbus-run-session -- env HINEKORA_TEST_DBUS_SESSION=1 bash "$0"
fi
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR=$(mktemp -d /tmp/hinekora-wayland.XXXXXX)
export XDG_CONFIG_HOME="$XDG_RUNTIME_DIR/config" XDG_CACHE_HOME="$XDG_RUNTIME_DIR/cache" XDG_DATA_HOME="$XDG_RUNTIME_DIR/data"
export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=sway
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1
unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
mkdir -p "$XDG_CONFIG_HOME/xdg-desktop-portal-wlr" "$XDG_CONFIG_HOME/xdg-desktop-portal"
cat > "$XDG_RUNTIME_DIR/sway.conf" <<EOF
xwayland force
output HEADLESS-1 resolution 1280x720
for_window [title="Generated aura source"] fullscreen enable
exec sh -c 'env > "$XDG_RUNTIME_DIR/session.env"'
EOF
printf '[preferred]\ndefault=wlr\n' > "$XDG_CONFIG_HOME/xdg-desktop-portal/portals.conf"
# Approve only this private compositor's generated output, without GUI input.
printf '[screencast]\noutput_name=HEADLESS-1\nchooser_type=none\nmax_fps=30\n' > "$XDG_CONFIG_HOME/xdg-desktop-portal-wlr/config"
sway -c "$XDG_RUNTIME_DIR/sway.conf" > "$XDG_RUNTIME_DIR/sway.log" 2>&1 &
trap 'kill $(jobs -pr) 2>/dev/null || true' EXIT
for attempt in $(seq 1 100); do
  if [ -f "$XDG_RUNTIME_DIR/session.env" ]; then break; fi
  sleep .1
done
if [ ! -f "$XDG_RUNTIME_DIR/session.env" ]; then cat "$XDG_RUNTIME_DIR/sway.log"; exit 1; fi
export WAYLAND_DISPLAY DISPLAY SWAYSOCK
WAYLAND_DISPLAY=$(sed -n 's/^WAYLAND_DISPLAY=//p' "$XDG_RUNTIME_DIR/session.env")
DISPLAY=$(sed -n 's/^DISPLAY=//p' "$XDG_RUNTIME_DIR/session.env")
SWAYSOCK=$(sed -n 's/^SWAYSOCK=//p' "$XDG_RUNTIME_DIR/session.env")
dbus-update-activation-environment WAYLAND_DISPLAY DISPLAY XDG_SESSION_TYPE XDG_CURRENT_DESKTOP XDG_CONFIG_HOME XDG_RUNTIME_DIR
pipewire > "$XDG_RUNTIME_DIR/pipewire.log" 2>&1 &
for attempt in $(seq 1 100); do
  if [ -S "$XDG_RUNTIME_DIR/pipewire-0" ]; then break; fi
  sleep .1
done
if [ ! -S "$XDG_RUNTIME_DIR/pipewire-0" ]; then cat "$XDG_RUNTIME_DIR/pipewire.log"; exit 1; fi
for attempt in $(seq 1 50); do
  if pw-cli info 0 >/dev/null 2>&1; then break; fi
  sleep .1
done
wireplumber > "$XDG_RUNTIME_DIR/wireplumber.log" 2>&1 &
"${HINEKORA_TEST_PORTAL_BIN:-${RUNNER_TEMP:-/tmp}/hinekora-test-portal/build/xdg-desktop-portal-wlr}" > "$XDG_RUNTIME_DIR/wlr.log" 2>&1 &
/usr/libexec/xdg-desktop-portal > "$XDG_RUNTIME_DIR/portal.log" 2>&1 &
sleep 1
export LIBGL_ALWAYS_SOFTWARE=1
timeout 60s node scripts/run-linux-electron.mjs --browser .github/scripts/smoke-linux-aura.mjs --portal || {
  cat "$XDG_RUNTIME_DIR/wlr.log" "$XDG_RUNTIME_DIR/portal.log" "$XDG_RUNTIME_DIR/pipewire.log"
  exit 1
}
