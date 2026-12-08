function AppSetupLinuxInfo() {
  if (window.electron?.app?.platform !== "linux") return null;

  return (
    <aside
      aria-label="Experimental Linux support"
      className="mt-4 space-y-2 rounded-lg border border-info bg-secondary p-3 text-info text-sm"
    >
      <h3 className="m-0 font-semibold">Experimental Linux support</h3>
      <p className="m-0">
        Use a Wayland session with PipeWire, your desktop's screen-sharing
        service, and XWayland. Hinekora and the game use XWayland for window and
        game-focus detection.
      </p>
      <p className="m-0">
        In Recording or Rewind, choose Show Preview and select the game window
        or screen in the system sharing dialog. Preview, rewind, and recordings
        use that recording source. Aura overlays use a separate screen-sharing
        permission.
      </p>
    </aside>
  );
}

export { AppSetupLinuxInfo };
