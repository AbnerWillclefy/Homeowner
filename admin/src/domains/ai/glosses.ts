import type { TemplateReasons } from "./api";

// Short English labels for the fixed vocabulary the backend reports. Keep them all here.

/** Why a Resident's explanation is the template. Keys are the backend's templateReasons. */
export const TEMPLATE_REASON_LABELS: Record<keyof TemplateReasons, string> = {
  skipped_cap: "cap reached",
  skipped_budget: "tick budget spent",
  timeout: "timeout",
  error: "error",
  invalid_response: "invalid answer",
  rejected_by_referee: "rejected by the referee",
  partial: "some summaries rejected",
  notAsked: "not asked (rest day or LLM off)",
};
