import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "SplitWorkspace",
  tier: 1,
  category: "Layout",
  exports: ["SplitWorkspace", "WorkspacePane", "FloatingShelf"],
  intent: ["A hairline-tiled multi-pane workspace with optional translucent floating tool or inspector shelves"],
  use_when:
    "A media canvas, timeline, outliner and property inspector share one frame separated by 1px hairline gutters, with optional collapsible corner shelves floating over the viewport.",
  never_when: [
    "Nested Card components wrapping a canvas and its timeline or inspector",
    "Page-level forms or dashboard tile grids (use Card or Space)",
  ],
  props_rules: [
    "Set borderless on nested SplitWorkspace regions so adjacent panes share a single 1px hairline divider",
    "Place FloatingShelf inside a WorkspacePane so it anchors to the viewport corners without shifting layout",
  ],
  replaces: [],
});
