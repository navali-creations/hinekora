import { useEffect } from "react";

import { useCapturePreviewShallow } from "~/renderer/store";

export function useNativeCapturePreview(
  requestKey: string | null,
  onClosed: () => void,
) {
  const { nativePreview, requestVersion, open, close, finish } =
    useCapturePreviewShallow((state) => ({
      nativePreview: state.nativePreview,
      requestVersion: state.nativePreviewRequestVersion,
      open: state.openNativePreview,
      close: state.closeNativePreview,
      finish: state.finishNativePreview,
    }));

  // biome-ignore lint/correctness/useExhaustiveDependencies: a source-change request intentionally starts a new selection.
  useEffect(() => {
    if (!requestKey) return;
    const requestId = open();
    const handleClosed = (closedId: string) => {
      if (finish(closedId)) onClosed();
    };
    const unsubscribe =
      window.electron.capturePreview.onNativePreviewClosed(handleClosed);
    return () => {
      unsubscribe();
      void close(requestId);
    };
  }, [requestKey, requestVersion, open, close, finish, onClosed]);

  return nativePreview;
}
