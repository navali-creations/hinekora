import type { ChangeEvent } from "react";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import {
  workflowCategories,
  workflowSource,
} from "../../AuraWorkflows.utils/AuraWorkflows.utils";

export function WorkflowConditionField({
  id,
  index,
}: {
  id: string;
  index: number;
}) {
  const option = useAuraWorkflows((state) =>
    state.draft.options.find((item) => item.id === id),
  );
  const sources = useAuraWorkflows((state) => state.sources);
  const edit = useAuraWorkflows((state) => state.edit);
  const condition = option?.conditions[index];
  if (!condition || !option) return null;
  const fieldId = `workflow-value-${id}-${index}`;
  const handleChange = (
    event: ChangeEvent<HTMLSelectElement | HTMLInputElement>,
  ) => {
    const field = event.currentTarget.dataset.field;
    const value = event.currentTarget.value;
    edit((draft) => {
      const target = draft.options.find((item) => item.id === id)?.conditions[
        index
      ];
      if (!target) return;
      if (field === "game")
        target.game = value === "poe1" || value === "poe2" ? value : null;
      else if (field === "source")
        target.source = sources[Number(value)]
          ? workflowSource(sources[Number(value)]!)
          : null;
      else if (field === "width" || field === "height")
        target[field] = value ? Number(value) : null;
    });
  };
  const selectedSource = sources.findIndex((source) => {
    const candidate = workflowSource(source),
      saved = condition.source;
    return (
      !!saved &&
      saved.kind === candidate.kind &&
      (saved.game ? saved.game === candidate.game : saved.id === candidate.id)
    );
  });
  return (
    <div
      className={
        option.operator === "or" && option.conditions.length > 1
          ? "aw-alternative"
          : "aw-option-field"
      }
    >
      <label className="aw-option-label" htmlFor={fieldId}>
        {workflowCategories[option.type]}
        {option.type === "resolution" ? " · screen pixels" : ""}
      </label>
      {option.type === "resolution" ? (
        <div className="aw-resolution">
          <input
            id={fieldId}
            aria-label="Resolution width"
            data-field="width"
            type="number"
            min="1"
            max="100000"
            step="1"
            placeholder="Width"
            value={condition.width ?? ""}
            onChange={handleChange}
          />
          <span>×</span>
          <input
            aria-label="Resolution height"
            data-field="height"
            type="number"
            min="1"
            max="100000"
            step="1"
            placeholder="Height"
            value={condition.height ?? ""}
            onChange={handleChange}
          />
        </div>
      ) : option.type === "game" ? (
        <select
          className="select select-sm w-full min-w-0 nodrag nowheel"
          id={fieldId}
          data-field="game"
          value={condition.game ?? ""}
          onChange={handleChange}
        >
          <option value="" disabled>
            Select a game
          </option>
          <option value="poe1">Path of Exile 1</option>
          <option value="poe2">Path of Exile 2</option>
        </select>
      ) : (
        <select
          className="select select-sm w-full min-w-0 nodrag nowheel"
          id={fieldId}
          data-field="source"
          value={
            selectedSource >= 0
              ? String(selectedSource)
              : condition.source
                ? "saved"
                : ""
          }
          onChange={handleChange}
        >
          <option value="" disabled>
            Select a screen or window
          </option>
          {condition.source && selectedSource < 0 && (
            <option value="saved" disabled>
              {condition.source.label} (unavailable)
            </option>
          )}
          {sources.map((source, sourceIndex) => (
            <option
              key={source.id}
              value={sourceIndex}
              disabled={source.available === false}
            >
              {source.name}
            </option>
          ))}
        </select>
      )}
      {!condition.whenId && (
        <p className="aw-group-hint">
          Connect a {workflowCategories[option.type].toLowerCase()} condition.
        </p>
      )}
    </div>
  );
}
