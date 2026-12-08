import clsx from "clsx";
import { type ChangeEventHandler, type ReactNode, useId } from "react";

interface SettingsToggleRowProps {
  ariaLabel?: string;
  checked: boolean;
  description?: ReactNode;
  disabled?: boolean;
  label: ReactNode;
  onChange: ChangeEventHandler<HTMLInputElement>;
  statusClassName?: string;
  statusLabel?: ReactNode;
  statusRole?: "alert" | "status";
}

function SettingsToggleRow({
  ariaLabel,
  checked,
  description,
  disabled = false,
  label,
  onChange,
  statusClassName,
  statusLabel,
  statusRole,
}: SettingsToggleRowProps) {
  const inputId = useId();
  const descriptionId = `${inputId}-description`;
  return (
    <div className="py-3">
      <label
        htmlFor={inputId}
        className={clsx("grid grid-cols-[minmax(0,1fr)_auto] gap-4", {
          "cursor-not-allowed opacity-60": disabled,
          "cursor-pointer": !disabled,
        })}
      >
        <div className="min-w-0 [text-wrap:wrap]">
          <span className="font-semibold text-sm">{label}</span>
          {description && (
            <p
              className="mt-1 mb-0 text-base-content/60 text-sm"
              id={descriptionId}
            >
              {description}
            </p>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-2 self-start">
          {statusLabel && (
            <span
              className={clsx("font-medium text-xs", statusClassName)}
              role={statusRole}
            >
              {statusLabel}
            </span>
          )}
          <input
            aria-describedby={description ? descriptionId : undefined}
            aria-label={ariaLabel}
            checked={checked}
            className="toggle toggle-primary toggle-sm"
            disabled={disabled}
            id={inputId}
            type="checkbox"
            onChange={onChange}
          />
        </span>
      </label>
    </div>
  );
}

export { SettingsToggleRow };
