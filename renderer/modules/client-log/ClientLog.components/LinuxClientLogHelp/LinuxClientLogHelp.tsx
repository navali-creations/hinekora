function LinuxClientLogHelp() {
  if (window.electron?.app?.platform !== "linux") return null;

  return (
    <div className="space-y-2 rounded-lg border border-base-content/10 bg-base-100 p-3 text-base-content/70 text-xs">
      <p className="m-0">
        In Steam, open the game's Properties, then Installed Files, then Browse.
        Select Client.txt inside the game's logs folder. This also works for
        Proton games and custom Steam libraries.
      </p>
      <details>
        <summary className="cursor-pointer font-medium">
          Typical Linux Steam locations
        </summary>
        <dl className="mt-2 space-y-2">
          <div>
            <dt>Steam</dt>
            <dd className="m-0 break-all font-mono">
              ~/.local/share/Steam/steamapps/common/Path of
              Exile/logs/Client.txt
            </dd>
          </div>
          <div>
            <dt>Steam Flatpak</dt>
            <dd className="m-0 break-all font-mono">
              ~/.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Path
              of Exile/logs/Client.txt
            </dd>
          </div>
        </dl>
        <p className="mt-2 mb-0">
          For Path of Exile 2, use the Path of Exile 2 folder. Your Steam
          library may be on another drive or in a different folder.
        </p>
      </details>
      <p className="m-0">
        For Wine or another launcher, browse to the game installation inside its
        Wine prefix and select logs/Client.txt, or logs/KakaoClient.txt for
        Kakao Games. Start the game once if the log does not exist. Enable
        hidden files in the file chooser to reach folders beginning with a dot.
      </p>
    </div>
  );
}

export { LinuxClientLogHelp };
