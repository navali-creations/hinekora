import { app, desktopCapturer, session } from "electron";

const DISPLAY_MEDIA_SOURCE_REQUEST_TTL_MS = 5_000;

interface PreparedDisplayMediaSource {
  expiresAtMs: number;
  sourceId: string;
}

class CapturePreviewDisplayMediaAuthorizer {
  private availableSources = new Map<string, Electron.Video>();
  private preparedSources = new Map<string, PreparedDisplayMediaSource>();

  replaceAvailableSources(sources: Iterable<Electron.Video>): void {
    const availableSources = new Map<string, Electron.Video>();
    for (const source of sources) {
      availableSources.set(source.id, source);
    }
    this.availableSources = availableSources;
  }

  prepare(
    processId: number,
    frameId: number,
    sourceId: string,
    now = Date.now(),
  ): boolean {
    const source = this.availableSources.get(sourceId);
    if (!source) {
      return false;
    }

    this.prune(now);
    this.preparedSources.set(createDisplayMediaRequestKey(processId, frameId), {
      expiresAtMs: now + DISPLAY_MEDIA_SOURCE_REQUEST_TTL_MS,
      sourceId: source.id,
    });
    return true;
  }

  consume(
    processId: number,
    frameId: number,
    now = Date.now(),
  ): Electron.Video | null {
    const key = createDisplayMediaRequestKey(processId, frameId);
    const preparedSource = this.preparedSources.get(key) ?? null;
    this.preparedSources.delete(key);

    if (!preparedSource || preparedSource.expiresAtMs < now) {
      return null;
    }

    return this.availableSources.get(preparedSource.sourceId) ?? null;
  }

  private prune(now: number): void {
    for (const [key, preparedSource] of this.preparedSources) {
      if (preparedSource.expiresAtMs < now) {
        this.preparedSources.delete(key);
      }
    }
  }
}

function registerCapturePreviewDisplayMediaHandler(
  authorizer: CapturePreviewDisplayMediaAuthorizer,
  targetSession: Pick<
    Electron.Session,
    "setDisplayMediaRequestHandler"
  > = session.defaultSession,
  pickSystemSource?: () => Promise<Electron.Video | null>,
): void {
  const pendingPickers = new Set<string>();
  targetSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      const frame = request.frame;
      const source = frame
        ? authorizer.consume(frame.processId, frame.routingId)
        : null;
      if (request.videoRequested && source?.id === "portal:desktop") {
        if (!frame || !pickSystemSource) {
          callback({});
          return;
        }
        const key = createDisplayMediaRequestKey(
          frame.processId,
          frame.routingId,
        );
        if (pendingPickers.has(key)) {
          callback({});
          return;
        }
        pendingPickers.add(key);
        void (async () => {
          let selected: Electron.Video | null = null;
          try {
            if (!frame.detached) selected = await pickSystemSource();
            if (frame.detached) selected = null;
          } catch {
            // Cancelling or denying the system picker ends this request.
          }
          pendingPickers.delete(key);
          try {
            callback(selected ? { video: selected } : {});
          } catch {
            // The requesting renderer may have closed while its picker was open.
          }
        })();
        return;
      }
      callback(request.videoRequested && source ? { video: source } : {});
    },
    { useSystemPicker: false },
  );
}

async function pickSystemDisplayMediaSource(): Promise<Electron.Video | null> {
  // Match WebRTC's Wayland prerequisite and require our launcher to enable its
  // PipeWire capturer. X11 enumeration is never a system permission selection.
  if (
    process.env.XDG_SESSION_TYPE !== "wayland" ||
    !process.env.WAYLAND_DISPLAY ||
    !app.commandLine
      .getSwitchValue("enable-features")
      .split(",")
      .includes("WebRTCPipeWireCapturer") ||
    app.commandLine
      .getSwitchValue("disable-features")
      .split(",")
      .includes("WebRTCPipeWireCapturer")
  )
    return null;
  const sources = await desktopCapturer.getSources({
    types: ["screen", "window"],
    thumbnailSize: { width: 0, height: 0 },
  });
  // The forced generic PipeWire capturer delegates selection to the portal.
  const source = sources.length === 1 ? sources[0] : null;
  return source ? { id: source.id, name: source.name } : null;
}

function createDisplayMediaRequestKey(
  processId: number,
  frameId: number,
): string {
  return `${processId}:${frameId}`;
}

export {
  CapturePreviewDisplayMediaAuthorizer,
  pickSystemDisplayMediaSource,
  registerCapturePreviewDisplayMediaHandler,
};
