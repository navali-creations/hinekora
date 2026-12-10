import {
  FiClipboard,
  FiDownload,
  FiMoreHorizontal,
  FiRefreshCw,
  FiUpload,
} from "react-icons/fi";

import { useDismissibleDetails } from "~/renderer/hooks/useDismissibleDetails/useDismissibleDetails";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { useWorkflowTransfer } from "../../AuraWorkflows.store/WorkflowTransfer.store";

export function WorkflowMoreMenu() {
  const {
    ref: details,
    close: closeMenu,
    onBlur: handleBlur,
  } = useDismissibleDetails();
  const saving = useAuraWorkflows((state) => state.saving);
  const refreshSources = useAuraWorkflows((state) => state.refreshSources);
  const busy = useWorkflowTransfer((state) => state.busy);
  const copyAiPrompt = useWorkflowTransfer((state) => state.copyAiPrompt);
  const exportJson = useWorkflowTransfer((state) => state.exportJson);
  const openImport = useWorkflowTransfer((state) => state.openImport);
  const handleCopy = () => {
    closeMenu();
    void copyAiPrompt();
  };
  const handleExportWorkflow = () => {
    closeMenu();
    void exportJson();
  };
  const handleImport = () => {
    closeMenu();
    openImport();
  };
  const handleRefresh = () => {
    closeMenu();
    void refreshSources();
  };
  return (
    <details
      ref={details}
      className="dropdown dropdown-end"
      onBlur={handleBlur}
    >
      <summary
        className="btn btn-ghost btn-square btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden"
        aria-label="More workflow options"
      >
        <FiMoreHorizontal size={20} aria-hidden="true" />
      </summary>
      <ul className="dropdown-content z-30 mt-2 grid w-max max-w-[calc(100vw-2rem)] list-none grid-cols-1 gap-1 rounded-box border border-base-content/10 bg-base-200 p-2 shadow-lg">
        <li>
          <button
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-base-300 disabled:cursor-default disabled:opacity-40"
            type="button"
            aria-label="Copy AI prompt"
            aria-describedby="workflow-copy-description"
            disabled={saving || busy}
            onClick={handleCopy}
          >
            <FiClipboard
              className="shrink-0 text-base-content/70"
              size={16}
              aria-hidden="true"
            />
            <span className="ml-auto min-w-0 text-right">
              <span className="block text-sm">Copy AI prompt</span>
              <span
                id="workflow-copy-description"
                className="block text-base-content/60 text-xs"
              >
                Context for your AI assistant
              </span>
            </span>
          </button>
        </li>
        <li>
          <button
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-base-300 disabled:cursor-default disabled:opacity-40"
            type="button"
            aria-label="Export workflow JSON…"
            aria-describedby="workflow-export-description"
            disabled={saving || busy}
            onClick={handleExportWorkflow}
          >
            <FiUpload
              className="shrink-0 text-base-content/70"
              size={16}
              aria-hidden="true"
            />
            <span className="ml-auto min-w-0 text-right">
              <span className="block text-sm">Export workflow JSON…</span>
              <span
                id="workflow-export-description"
                className="block text-base-content/60 text-xs"
              >
                Save the current rules as JSON
              </span>
            </span>
          </button>
        </li>
        <li
          role="separator"
          aria-orientation="horizontal"
          className="my-1 border-t border-base-content/10"
        />
        <li>
          <button
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-base-300 disabled:cursor-default disabled:opacity-40"
            type="button"
            aria-label="Import workflow JSON…"
            aria-describedby="workflow-import-description"
            disabled={saving || busy}
            onClick={handleImport}
          >
            <FiDownload
              className="shrink-0 text-base-content/70"
              size={16}
              aria-hidden="true"
            />
            <span className="ml-auto min-w-0 text-right">
              <span className="block text-sm">Import workflow JSON…</span>
              <span
                id="workflow-import-description"
                className="block text-base-content/60 text-xs"
              >
                Build rules from a JSON file or text
              </span>
            </span>
          </button>
        </li>
        <li
          className="my-1 border-t border-base-content/10"
          role="separator"
          aria-orientation="horizontal"
        />
        <li>
          <button
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-base-300 disabled:cursor-default disabled:opacity-40"
            type="button"
            aria-label="Rescan screens & windows"
            aria-describedby="workflow-rescan-description"
            disabled={saving || busy}
            onClick={handleRefresh}
          >
            <FiRefreshCw
              className="shrink-0 text-base-content/70"
              size={16}
              aria-hidden="true"
            />
            <span className="ml-auto min-w-0 text-right">
              <span className="block text-sm">
                Rescan screens &amp; windows
              </span>
              <span
                id="workflow-rescan-description"
                className="block text-base-content/60 text-xs"
              >
                Update available screens and windows
              </span>
            </span>
          </button>
        </li>
      </ul>
    </details>
  );
}
