import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "ColorSwatchGroup",
  tier: 1,
  category: "Inputs",
  sizing: "fixed",
  exports: ["ColorSwatchGroup", "COLOR_SWATCH_PRESETS"],
  intent: ["Pick a colour for a project, workspace or course"],
  use_when:
    "Choosing an entity's colour from the preset palette, with an optional custom colour; variant condensed in a menu or a card.",
  never_when: [
    'A raw <input type="color">',
    "A RadioGroup or hand-drawn circles for colours",
    "Colours that carry meaning (status, severity): use the semantic tokens instead",
  ],
  props_rules: [
    "variant default on settings pages and in dialogs; condensed only in a menu, a popover or a card row",
    "label names the group; without one, pass aria-label",
    "presets defaults to COLOR_SWATCH_PRESETS (the project palette); pass your own only for another palette",
    "value is #RRGGBB; a custom colour comes back in upper case",
  ],
  replaces: ['jsx:<input type="color">'],
  retired: ["services/lse/web/apps/labelstudio/src/components/ColorPicker/ColorPicker.jsx"],
  notes:
    "Inside the form kit, render it through FormControl. The preset palette is data (color-swatch-presets.json): its values are the accent base colours.",
});
