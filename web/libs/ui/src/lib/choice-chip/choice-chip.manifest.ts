import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "ChoiceChip",
  tier: 1,
  category: "Inputs",
  sizing: "control",
  exports: ["ChoiceChip"],
  intent: ["Pick labels or choices from a row of chips"],
  use_when:
    "A labeling palette or answer choices shown as chips the annotator toggles: one or several selected, with an optional label colour dot, alias and hotkey, wrapping long labels in list layouts.",
  never_when: [
    "A design-system Button restyled into a chip (height, padding or inner span overrides)",
    "A label colour used as the chip fill (it is an accent; selectedColor exists only for legacy saved interfaces)",
    "Switching a view or format (use SegmentedControl)",
    "Described options in a form (use RadioGroup or CheckboxGroup)",
  ],
  props_rules: [
    "size small in a bar or panel, smaller inside a repeated row",
    "label names the chip; pass a tooltip for hints and disabled reasons",
    "wrap only in list and sidebar layouts",
  ],
  replaces: [],
  retired: ["services/lse/web/libs/interface-components/src/shared/controls/SelectableChip.tsx"],
});
