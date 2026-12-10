import { ViewportPortal } from "@xyflow/react";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { WorkflowAddMenu } from "../WorkflowAddMenu/WorkflowAddMenu";
import { WorkflowJunction } from "../WorkflowJunction/WorkflowJunction";

export function WorkflowColumns() {
  const draft = useAuraWorkflows((state) => state.draft);
  return (
    <ViewportPortal>
      <div className="aw-column-guides" aria-hidden="true">
        <i style={{ left: 248 }} />
        <i style={{ left: 636 }} />
        <i style={{ left: 934 }} />
      </div>
      <div
        className="aw-flow-head aw-column-head"
        style={{ left: 24, width: 180 }}
      >
        <h2>When</h2>
        <WorkflowAddMenu column="when" />
      </div>
      <div
        className="aw-flow-head aw-column-head"
        style={{ left: 292, width: 300 }}
      >
        <h2>Is</h2>
        <WorkflowAddMenu column="is" />
      </div>
      <div
        className="aw-flow-head aw-column-head"
        style={{ left: 680, width: 210 }}
      >
        <h2>Use profile</h2>
        <WorkflowAddMenu column="profile" />
      </div>
      <div
        className="aw-flow-head aw-column-head"
        style={{ left: 978, width: 280 }}
      >
        <h2>Preview</h2>
      </div>
      {draft.options
        .filter((option) => option.conditions.length > 1)
        .map((option) => (
          <WorkflowJunction key={option.id} id={option.id} kind="option" />
        ))}
      {draft.rules
        .filter((rule) => rule.optionIds.length > 1)
        .map((rule) => (
          <WorkflowJunction key={rule.id} id={rule.id} kind="rule" />
        ))}
    </ViewportPortal>
  );
}
