#!/bin/bash
set -euo pipefail
# The old, unmodified backend supports SHM on a software-only compositor.
# Newer wlr backends require DMA-BUF for screencopy v3 (upstream issue #289).
# This is a test dependency, never installed into Hinekora packages.
TEST_ROOT="${RUNNER_TEMP:-/tmp}/hinekora-test-portal"
mkdir -p "$TEST_ROOT/source"
curl -fsSL https://github.com/emersion/xdg-desktop-portal-wlr/archive/7c0f35256023a8fbb18e0ce079f0c3bf7df9470b.tar.gz -o "$TEST_ROOT/source.tar.gz"
tar -xf "$TEST_ROOT/source.tar.gz" -C "$TEST_ROOT/source" --strip-components=1
meson setup "$TEST_ROOT/build" "$TEST_ROOT/source" -Dman-pages=disabled
ninja -C "$TEST_ROOT/build"
