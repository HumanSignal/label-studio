import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "EditorToolbar",
  tier: 1,
  category: "Layout",
  exports: ["EditorToolbar", "EditorToolbarGroup", "EditorToolbarMenu", "EditorToolbarSeparator"],
  intent: ["A single-row canvas or editor header bar with grouped popover menus"],
  use_when:
    "A canvas, viewer or studio editor needs one compact horizontal header row with leading menus, centered mode tools and trailing overlay/display popovers without stacking collapsible panels.",
  never_when: [
    "Stacked CollapsiblePanels or disclosure rows placed across the top of a viewport",
    "Page-level navigation tabs (use Tabs)",
    "A plain list of actions without rich controls inside (use Dropdown)",
  ],
  props_rules: [
    "Every Button inside EditorToolbar uses size='small' so the header stays on one 32px control rhythm",
    "Pass scope ref to EditorToolbarMenu when canvas clicks should keep an active tool popover open",
    "Pass colorScheme to EditorToolbarMenu when rendering inside a separately themed canvas root",
  ],
  replaces: [],
});
