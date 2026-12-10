import { createFileRoute } from "@tanstack/react-router";

import { AuraWorkflowsPage } from "~/renderer/modules/aura-workflows/AuraWorkflows.page/AuraWorkflowsPage/AuraWorkflowsPage";
export const Route = createFileRoute("/profile-workflows")({
  component: AuraWorkflowsPage,
});
