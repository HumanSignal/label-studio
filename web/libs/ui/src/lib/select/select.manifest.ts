import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "Select",
  tier: 1,
  category: "Inputs",
  sizing: "control",
  exports: ["Select"],
  intent: ["Pick one or several values from a flat list"],
  use_when:
    "Choosing from a flat list of options, single or multiple, searchable or not. With multiple, add requireApply when picks should only take effect on an Apply click (long lists, or a change that reloads data). With readOnly set to display it is a display: a table cell or summary whose trigger shows the first values (renderSelected with a SummaryLabel) and opens the full list to read (optionRenderer for the row, listMeta for the count). Pass trigger when another element (a +N tile, a count) opens that list in place of the Select button. With look `ghost` it is a read-only value in a column of editable Selects (a role the viewer cannot change): same props as the editable rows, no border, fill or caret, never opens, and its text and badges line up with theirs.",
  never_when: ["A raw <select>", "Hierarchies (use TreeSelect)", "Free text (use Input once it exists)"],
  replaces: [],
  retired: [
    "services/lse/web/apps/labelstudio/src/components/Form/Elements/Select/Select.tsx",
    "services/lse/web/apps/labelstudio/src/components/MultiSelect/MultiSelect.tsx",
    "services/lso/web/libs/datamanager/src/components/Common/Form/Elements/MultiSelect/MultiSelect.jsx",
    "services/lso/web/apps/labelstudio/src/components/Form/Elements/Select/Select.jsx",
    "services/lso/web/libs/datamanager/src/components/Common/Form/Elements/Select/Select.jsx",
  ],
});
