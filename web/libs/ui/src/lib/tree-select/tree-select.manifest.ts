import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "TreeSelect",
  tier: 2,
  category: "Inputs",
  sizing: "control",
  exports: ["TreeSelect", "TreeSelectItem"],
  intent: [],
  use_when:
    'Choosing from a hierarchy, or showing one: `selection` multiple (checkboxes), single (radios on the leaves) or none (a read-only tree). Drawn in place, or behind a trigger with `display="dropdown"`: search, an "all" row, Apply, header, list header and footer slots.',
  never_when: [
    "A flat list (use Select)",
    "A new MultiTreeSelectDropdown: it is the tree the pickers still use until they move here",
  ],
  props_rules: [
    "records become nodes with treeNodesFromSchema; its values are the path ids MultiTreeSelect emits",
    "typed nodes (type workspace or project) draw their own icon; renderNode adds badges, counts and trailing cells",
    "lazy children: isLeaf false plus onExpand; page them with a node footer, the top level with onListScroll",
    "a read-only cell passes selection none and a SummaryLabel as selectionTrigger",
  ],
  replaces: [],
});
