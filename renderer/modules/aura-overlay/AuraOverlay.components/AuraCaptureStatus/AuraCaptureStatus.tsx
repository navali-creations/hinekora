import { OverlayNotice } from "~/renderer/components/OverlayNotice/OverlayNotice";
import { useAuraOverlayShallow, useCropEditorSelector } from "~/renderer/store";

import styles from "./AuraCaptureStatus.module.css";

function AuraCaptureStatus() {
  const { captureState, requestCaptureSource } = useAuraOverlayShallow(
    (auraOverlay) => ({
      captureState: auraOverlay.captureState,
      requestCaptureSource: auraOverlay.requestCaptureSource,
    }),
  );
  const locked = useCropEditorSelector(
    (cropEditor) => cropEditor.auraOverlayLocked,
  );
  if (!captureState || (locked && captureState.isActive)) return null;

  const message = captureState.isStarting
    ? "Choose the game window or screen to mirror in the system dialog."
    : captureState.error
      ? "Aura capture stopped. Choose a source to resume mirroring."
      : captureState.isActive
        ? "Aura mirroring is active."
        : "Choose the game window or screen to mirror your auras.";

  return (
    <OverlayNotice className={styles.notice}>
      <span>{message}</span>
      {locked ? (
        <span>Unlock auras to choose a source.</span>
      ) : (
        <button
          className={`btn btn-primary btn-sm ${styles.action}`}
          disabled={captureState.isStarting}
          onClick={requestCaptureSource}
          type="button"
        >
          {captureState.isActive ? "Change aura source" : "Choose aura source"}
        </button>
      )}
    </OverlayNotice>
  );
}

export { AuraCaptureStatus };
