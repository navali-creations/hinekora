import { useEffect, useRef } from "react";

import { Modal, type ModalHandle } from "~/renderer/components/Modal/Modal";
import { useStateTransferShallow } from "~/renderer/store";

export function AuraProfileImportDialog() {
  const modal = useRef<ModalHandle>(null);
  const preview = useStateTransferShallow((state) => state.preview);
  const importPortable = useStateTransferShallow(
    (state) => state.importPortable,
  );
  const cancelImport = useStateTransferShallow((state) => state.cancelImport);
  const busy = useStateTransferShallow((state) => state.isBusy);
  const message = useStateTransferShallow((state) => state.lastMessage);
  useEffect(() => {
    if (preview) modal.current?.open();
    else modal.current?.close();
  }, [preview]);
  const handleMerge = () => importPortable("merge");
  const handleReplace = () => importPortable("replace");
  return (
    <Modal
      ref={modal}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      onClose={cancelImport}
      surface="base-200"
    >
      <h2 className="font-bold text-lg">Import profiles</h2>
      <p className="mt-2 text-sm">
        {preview?.profileCount ?? 0} aura profiles,{" "}
        {preview?.captureProfileCount ?? 0} capture profiles, and{" "}
        {preview?.replayClipCount ?? 0} clips.
      </p>
      <p className="mt-2 text-sm text-base-content/70">
        The backup includes workflow rules and app settings. Video files stay in
        your media folder.
      </p>
      <p className="mt-2 text-sm text-base-content/70">
        Add keeps your current rules and fallback, and appends imported rules
        after them. Replace replaces the rules. Both apply the backup’s app
        settings.
      </p>
      <p className="mt-2 text-sm" role="status">
        {message}
      </p>
      <div className="modal-action">
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={busy}
          onClick={cancelImport}
        >
          Cancel
        </button>
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled={busy}
          onClick={handleMerge}
        >
          Add to current profiles
        </button>
        <button
          className="btn btn-error btn-sm"
          type="button"
          disabled={busy}
          onClick={handleReplace}
        >
          Replace profiles
        </button>
      </div>
    </Modal>
  );
}
