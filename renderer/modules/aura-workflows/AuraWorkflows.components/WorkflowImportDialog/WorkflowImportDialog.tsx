import { type ChangeEvent, useEffect, useRef } from "react";

import { Modal, type ModalHandle } from "~/renderer/components/Modal/Modal";

import { workflowTransferMaxBytes } from "~/types";
import { useWorkflowTransfer } from "../../AuraWorkflows.store/WorkflowTransfer.store";

export function WorkflowImportDialog() {
  const modal = useRef<ModalHandle>(null);
  const busy = useWorkflowTransfer((state) => state.busy);
  const text = useWorkflowTransfer((state) => state.text);
  const error = useWorkflowTransfer((state) => state.error);
  const setText = useWorkflowTransfer((state) => state.setText);
  const readFile = useWorkflowTransfer((state) => state.readFile);
  const closeImport = useWorkflowTransfer((state) => state.closeImport);
  const importJson = useWorkflowTransfer((state) => state.importJson);
  useEffect(() => {
    modal.current?.open();
  }, []);
  const handleText = (event: ChangeEvent<HTMLTextAreaElement>) =>
    setText(event.currentTarget.value);
  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (file) void readFile(file);
    event.currentTarget.value = "";
  };
  return (
    <Modal
      ref={modal}
      size="lg"
      surface="base-200"
      closeOnEscape={!busy}
      closeOnBackdrop={!busy}
      onClose={closeImport}
    >
      <h2 className="font-bold text-lg">Import workflow JSON</h2>
      <p className="mt-2 text-sm text-base-content/70">
        Paste your assistant’s response or upload its JSON file. This replaces
        the graph in the editor, including unsaved edits. Review the previews
        and Save rules to apply it.
      </p>
      <label className="mt-4 block text-sm" htmlFor="workflow-json-file">
        Upload JSON file (up to 2 MB)
      </label>
      <input
        id="workflow-json-file"
        className="file-input file-input-bordered file-input-sm mt-2 w-full"
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={handleFile}
      />
      <label className="mt-4 block text-sm" htmlFor="workflow-json-text">
        Workflow JSON
      </label>
      <textarea
        id="workflow-json-text"
        className="textarea textarea-bordered mt-2 h-64 w-full font-mono text-xs"
        value={text}
        maxLength={workflowTransferMaxBytes}
        disabled={busy}
        onChange={handleText}
        placeholder="Paste the workflow JSON here"
      />
      {error && (
        <p className="mt-2 text-error text-sm" role="alert">
          {error}
        </p>
      )}
      <div className="modal-action">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={closeImport}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy || !text.trim()}
          onClick={importJson}
        >
          {busy ? "Preparing…" : "Load into editor"}
        </button>
      </div>
    </Modal>
  );
}
