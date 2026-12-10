import clsx from "clsx";
import type { MouseEvent } from "react";
import { FiChevronDown, FiInfo } from "react-icons/fi";

import { useDismissibleDetails } from "~/renderer/hooks/useDismissibleDetails/useDismissibleDetails";
import { useProfilesShallow } from "~/renderer/store";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { workflowCategories } from "../../AuraWorkflows.utils/AuraWorkflows.utils";

const categories = ["game", "source", "resolution"] as const;

export function WorkflowAddMenu({
  column,
}: {
  column: "when" | "is" | "profile";
}) {
  const { ref: details, close, onBlur: handleBlur } = useDismissibleDetails();
  const profiles = useProfilesShallow((state) => state.items);
  const whens = useAuraWorkflows((state) => state.draft.whens);
  const optionCount = useAuraWorkflows((state) => state.draft.options.length);
  const ruleCount = useAuraWorkflows((state) => state.draft.rules.length);
  const atLimit =
    column === "when"
      ? whens.length >= 24
      : column === "is"
        ? optionCount >= 256
        : ruleCount >= 256;
  const addWhen = useAuraWorkflows((state) => state.addWhen);
  const addOption = useAuraWorkflows((state) => state.addOption);
  const addRule = useAuraWorkflows((state) => state.addRule);
  const limitReason =
    column === "when"
      ? "You can have up to 24 When conditions. Remove one before adding another."
      : column === "is"
        ? "You can have up to 256 Is groups. Remove one before adding another."
        : "You can have up to 256 profile rules. Remove one before adding another.";
  const choices =
    column === "profile"
      ? profiles.length
        ? profiles.map((profile) => ({
            value: profile.id,
            label: profile.name,
            reason: atLimit ? limitReason : null,
          }))
        : [
            {
              value: "",
              label: "No profiles available",
              reason: "Create a profile in Aura Manager first.",
            },
          ]
      : categories.map((category) => ({
          value: category,
          label: workflowCategories[category],
          reason: atLimit
            ? limitReason
            : column === "is" && !whens.some((when) => when.type === category)
              ? `Add a ${workflowCategories[category]} condition in the When column first to enable this choice.`
              : null,
        }));
  const handleToggle = (event: MouseEvent<HTMLElement>) => {
    if (atLimit) event.preventDefault();
  };
  const handleAdd = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget.getAttribute("aria-disabled") === "true") return;
    const value = event.currentTarget.dataset.value;
    if (!value) return;
    if (column === "profile") addRule(value);
    else {
      if (value !== "game" && value !== "source" && value !== "resolution")
        return;
      if (column === "when") addWhen(value);
      else addOption(value);
    }
    close(true);
  };
  return (
    <details
      ref={details}
      className="aw-add-option dropdown dropdown-end nodrag nopan nowheel"
      onBlur={handleBlur}
    >
      <summary
        role="button"
        className="btn btn-outline btn-sm aw-column-add aw-add-option-trigger list-none [&::-webkit-details-marker]:hidden"
        aria-label={
          column === "when"
            ? "Add When condition"
            : column === "is"
              ? "Add Is option"
              : "Add profile rule"
        }
        aria-disabled={atLimit}
        onClick={handleToggle}
      >
        + Add <FiChevronDown size={12} aria-hidden="true" />
      </summary>
      <ul
        className="aw-add-option-menu dropdown-content"
        aria-label={
          column === "when"
            ? "When condition categories"
            : column === "is"
              ? "Is condition categories"
              : "Profile choices"
        }
      >
        {choices.map((choice) => (
          <li key={choice.value} className="aw-add-option-row">
            <button
              type="button"
              className={clsx("aw-add-option-item", {
                "tooltip tooltip-left": !!choice.reason,
              })}
              data-value={choice.value}
              aria-label={choice.label}
              aria-disabled={!!choice.reason}
              data-tip={choice.reason ?? undefined}
              onClick={handleAdd}
            >
              {choice.reason && (
                <span className="aw-add-option-help" aria-hidden="true">
                  <FiInfo size={14} />
                </span>
              )}
              <span className="aw-add-option-label">{choice.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
