import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { useWorkflowTransfer } from "../../AuraWorkflows.store/WorkflowTransfer.store";
import { WorkflowMoreMenu } from "../WorkflowMoreMenu/WorkflowMoreMenu";

export function WorkflowPageActions() {
  const dirty = useAuraWorkflows((state) => state.dirty);
  const saving = useAuraWorkflows((state) => state.saving);
  const save = useAuraWorkflows((state) => state.save);
  const discard = useAuraWorkflows((state) => state.discard);
  const busy = useWorkflowTransfer((state) => state.busy);
  return (
    <div className="flex gap-2">
      <button
        className="btn btn-ghost btn-sm"
        type="button"
        disabled={!dirty || saving || busy}
        onClick={discard}
      >
        Discard changes
      </button>
      <button
        className="btn btn-primary btn-sm"
        type="button"
        disabled={!dirty || saving || busy}
        onClick={save}
      >
        {saving ? "Saving…" : "Save rules"}
      </button>
      <WorkflowMoreMenu />
    </div>
  );
}
