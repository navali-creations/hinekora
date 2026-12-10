import { useEffect } from "react";

import { PageContainer } from "~/renderer/components/PageContainer/PageContainer";
import { PageHeader } from "~/renderer/components/PageHeader/PageHeader";

import { WorkflowCanvas } from "../../AuraWorkflows.components/WorkflowCanvas/WorkflowCanvas";
import { WorkflowFooter } from "../../AuraWorkflows.components/WorkflowFooter/WorkflowFooter";
import { WorkflowImportDialog } from "../../AuraWorkflows.components/WorkflowImportDialog/WorkflowImportDialog";
import { WorkflowPageActions } from "../../AuraWorkflows.components/WorkflowPageActions/WorkflowPageActions";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { useWorkflowTransfer } from "../../AuraWorkflows.store/WorkflowTransfer.store";
import "./AuraWorkflowsPage.css";

export function AuraWorkflowsPage() {
  const load = useAuraWorkflows((state) => state.load);
  const select = useAuraWorkflows((state) => state.select);
  const loaded = useAuraWorkflows((state) => state.loaded);
  const saving = useAuraWorkflows((state) => state.saving);
  const error = useAuraWorkflows((state) => state.error);
  const viewVersion = useAuraWorkflows((state) => state.viewVersion);
  const importOpen = useWorkflowTransfer((state) => state.importOpen);
  const busy = useWorkflowTransfer((state) => state.busy);
  useEffect(() => {
    void load();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        select(null);
        useAuraWorkflows.setState({ pending: null });
      }
    };
    window.addEventListener("keydown", handleEscape);
    const unsubscribe = window.electron.capturePreview.onRefreshRequested(
      () => {
        void useAuraWorkflows.getState().refreshSources();
      },
    );
    return () => {
      window.removeEventListener("keydown", handleEscape);
      unsubscribe();
    };
  }, [load, select]);
  return (
    <PageContainer className="gap-4">
      <PageHeader
        title="Profile Rules"
        actions={<WorkflowPageActions />}
        subtitle="Switch aura profiles for the selected game, capture screen or window, and screen resolution."
      />
      <fieldset
        className="aura-workflows"
        disabled={saving || busy}
        aria-label="Aura profile switching workflow"
      >
        {!loaded ? (
          <div className="aw-loading" role={error ? "alert" : "status"}>
            {error ?? "Loading workflows…"}
            <button type="button" onClick={load}>
              Retry
            </button>
          </div>
        ) : (
          <>
            <WorkflowCanvas key={viewVersion} />
            <WorkflowFooter />
          </>
        )}
      </fieldset>
      {importOpen && <WorkflowImportDialog />}
    </PageContainer>
  );
}
