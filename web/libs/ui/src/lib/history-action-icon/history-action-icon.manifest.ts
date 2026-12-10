import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "HistoryActionIcon",
  tier: 1,
  category: "Data display",
  exports: ["HistoryActionIcon"],
  intent: ["The outline icon that marks an annotation history action"],
  use_when:
    "A row of annotation history (submitted, updated, skipped, accepted, rejected, fixed, draft, prediction, imported, review removed, propagated): the classic editor and the Interface editor draw the same icon so the two match.",
  never_when: [
    "A hand-picked icon and colour per history action",
    "A status that is not an annotation history action (use Badge or Indicator)",
    "The only way the action is shown: the icon is decorative, render the action label next to it",
  ],
  props_rules: ["action is one of HISTORY_ACTIONS; unknown actions render nothing"],
  replaces: [],
});
