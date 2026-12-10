import { FiX } from "react-icons/fi";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";

interface WorkflowCardHeaderProps {
  id: string;
  label: string;
  kind: "when" | "option" | "rule";
}
export function WorkflowCardHeader({
  id,
  label,
  kind,
}: WorkflowCardHeaderProps) {
  const remove = useAuraWorkflows((state) => state.remove);
  const handleRemove = () => remove(kind, id);
  return (
    <div className="aw-node-head">
      <span className="aw-grip">{label}</span>
      <button
        className="aw-mini nodrag"
        type="button"
        aria-label={`Remove ${label}`}
        onClick={handleRemove}
      >
        <FiX size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
