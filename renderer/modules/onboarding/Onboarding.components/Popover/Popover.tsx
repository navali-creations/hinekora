import { type PopoverComponentProps, ReperePopover } from "@repere/react";
import clsx from "clsx";
import type { ReactNode } from "react";
import { useState } from "react";

import { useOnboardingActions } from "~/renderer/store";

import { useOnboardingMutationRefresh } from "../../Onboarding.hooks/useOnboardingMutationRefresh/useOnboardingMutationRefresh";
import { usePopoverViewportFit } from "../../Onboarding.hooks/usePopoverViewportFit/usePopoverViewportFit";
import { RepereButton } from "../RepereButton/RepereButton";
import styles from "./Popover.module.css";

type PopoverProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
} & PopoverComponentProps;

function Popover({
  title,
  subtitle,
  children,
  className,
  ...props
}: PopoverProps) {
  const [isDismissingAll, setIsDismissingAll] = useState(false);
  const { dismissAll } = useOnboardingActions();
  const runOnboardingMutation = useOnboardingMutationRefresh();
  const popoverRef = usePopoverViewportFit();

  const handleDismissAll = async () => {
    setIsDismissingAll(true);

    try {
      await runOnboardingMutation(() => dismissAll());
    } catch (error) {
      console.error("Failed to dismiss all onboarding beacons:", error);
    } finally {
      setIsDismissingAll(false);
    }
  };

  return (
    <ReperePopover
      {...props}
      ref={popoverRef}
      className={clsx(
        styles.popover,
        "w-[400px] rounded-2xl border-2 border-primary p-3 shadow-lg shadow-primary/50 [background:color-mix(in_oklab,var(--color-accent)_30%,black)]",
        className,
      )}
    >
      <ReperePopover.Title>
        <span className="font-bold text-xl text-primary">{title}</span>
      </ReperePopover.Title>
      <ReperePopover.Content
        className="min-h-0 overflow-y-auto overscroll-contain text-sm"
        data-testid="onboarding-popover-content"
      >
        {subtitle && <p className="text-base-content">{subtitle}</p>}
        {children && (
          <>
            <div className="divider divider-primary mt-2 mb-1" />
            {children}
          </>
        )}
      </ReperePopover.Content>
      <ReperePopover.Footer className="mt-3 flex shrink-0 gap-2">
        <button
          className="btn btn-ghost h-8 flex-1 text-primary hover:bg-primary/10 hover:text-primary disabled:text-primary/40"
          disabled={isDismissingAll}
          type="button"
          onClick={handleDismissAll}
        >
          {isDismissingAll ? "Dismissing..." : "Dismiss All"}
        </button>
        <ReperePopover.AcknowledgeButton
          as={RepereButton}
          className="btn btn-primary h-8 flex-1"
          type="button"
        >
          Got it
        </ReperePopover.AcknowledgeButton>
      </ReperePopover.Footer>
    </ReperePopover>
  );
}

export { Popover };
