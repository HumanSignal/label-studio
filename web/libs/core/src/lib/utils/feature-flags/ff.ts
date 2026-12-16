import {
  FF_DM_FAST_LOAD,
  FF_FIT_ANNOTATIONS_VERTICAL_LAYOUT,
  FF_INTERFACE_AGENT_SESSIONS,
  FF_INTERFACES,
  FF_INTERFACES_AGENT_WORKFLOW,
  FF_INTERFACES_SCENARIOS,
  FF_LSE_PROJECT_DASHBOARDS_V3_AGREEMENT_OVER_TIME,
  FF_NEW_STORAGES,
  FF_SEGMENT_ANYTHING_ML_BACKEND,
} from "./flags";

/**
 * Flags that must default to OFF even when ``feature_flags_default_value`` is ``true``
 * (on-prem / LSO offline defaults), so existing customers see zero behavior change unless
 * explicitly targeted in LaunchDarkly or enabled via environment variable.
 */
const FAIL_CLOSED_FLAGS = new Set<string>([FF_DM_FAST_LOAD, FF_LSE_PROJECT_DASHBOARDS_V3_AGREEMENT_OVER_TIME]);

const FLAGS_OVERRIDE: Record<string, boolean> = {
  // While it's safe to have overrides living here forever,
  // they could disrupt others' work if left. Keep it clean
  // and remove overrides before merging.
  //
  // Add your flags overrides as following:
  // [FF_FLAG_NAME]: boolean
  [FF_NEW_STORAGES]: true,
  // Remove before merging — local dev testing for vertical annotations sidebar
  [FF_FIT_ANNOTATIONS_VERTICAL_LAYOUT]: true,
};

/**
 * Checks if the Feature Flag is active or not.
 */
export const isActive = (id: string) => {
  const flags = window.APP_SETTINGS?.feature_flags || {};
  const defaultValue = FAIL_CLOSED_FLAGS.has(id) ? false : window.APP_SETTINGS?.feature_flags_default_value === true;
  const isSentryOSS =
    window?.APP_SETTINGS?.sentry_environment === "opensource" || process.env.NODE_ENV === "development";

  if (isSentryOSS && id in FLAGS_OVERRIDE) return FLAGS_OVERRIDE[id];
  if (id in flags) return flags[id] ?? defaultValue;

  return defaultValue;
};

/**
 * @deprecated
 */
export const isFlagEnabled = (id: string, flagList: Record<string, boolean>, defaultValue = false) => {
  if (id in flagList) {
    return flagList[id] ?? defaultValue;
  }
  return defaultValue;
};

/**
 * Checks if the Feature Flag is active or not.
 *
 * @deprecated Use `isActive` instead
 */
export function isFF(id: string) {
  const override: Record<string, boolean> = FLAGS_OVERRIDE;
  if (window?.APP_SETTINGS?.sentry_environment === "opensource" && id in override) {
    return override[id];
  }
  return isFlagEnabled(
    id,
    window.APP_SETTINGS?.feature_flags || {},
    FAIL_CLOSED_FLAGS.has(id) ? false : window.APP_SETTINGS?.feature_flags_default_value === true,
  );
}

/** True when the editor should render the SAM interactive UI. */
export const isSegmentAnythingEditorEnabled = () => isActive(FF_SEGMENT_ANYTHING_ML_BACKEND);

/** Agent chat/plan flow inside Interfaces; gated separately from the base Interfaces product flag. */
export const isInterfacesAgentWorkflowEnabled = () => isActive(FF_INTERFACES) && isActive(FF_INTERFACES_AGENT_WORKFLOW);

/** Server-side record of Interfaces Agent chat sessions (FIT-3628); only meaningful with the agent workflow on. */
export const isInterfaceAgentSessionsEnabled = () =>
  isInterfacesAgentWorkflowEnabled() && isActive(FF_INTERFACE_AGENT_SESSIONS);

/** Interaction tests (scenarios.js) inside Interfaces; gated separately from the agent workflow. */
export const isInterfaceScenariosEnabled = () => isActive(FF_INTERFACES) && isActive(FF_INTERFACES_SCENARIOS);

export * from "./flags";
