import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "Spinner",
  tier: 1,
  category: "Feedback",
  exports: ["Spinner", "SPINNER_SIZES"],
  intent: ["Something is loading and its layout is unknown", "Work running on content already on screen"],
  use_when:
    "We don't know the layout yet (a route whose body depends on the response, a chart of unknown type), or something runs on content already on screen (a refresh, the next page of a list, a value inside a control, a background job).",
  never_when: [
    "Content whose layout we know is not on screen yet (use Skeleton)",
    "The user pressed a button and waits for that request (use Button waiting)",
    "Inside a Button or a Skeleton",
    "An app-local spinner, possum or CSS keyframe animation",
  ],
  props_rules: [
    "size by what the spinner stands in for, not by the box: small (16) a line (text, control, cell, row, list footer, toolbar), medium (32, default) a section (card, tab, panel, dialog or popover body), large (64) the page (the route's whole content area)",
    "fill when the spinner replaces the parent's whole content (nearly always for medium and large); the parent owns the height, never a centring wrapper",
    "label names it for screen readers (default Loading); showLabel prints it, only with small, as a status sentence; medium and large show no text",
  ],
  replaces: ["jsx:an icon or ring with animate-spin", "css:a local @keyframes rotate loader"],
  retired: [
    "services/lso/web/libs/datamanager/src/components/DataManager/Toolbar/LoadingPossum.jsx",
    "services/lso/web/apps/labelstudio/src/components/Spinner/Spinner.jsx",
    "services/lse/web/apps/labelstudio/src/components/Spinner/Spinner.tsx",
    "services/lse/web/apps/labelstudio/src/components/SpinnerCircle/SpinnerCircle.jsx",
    "services/lse/web/apps/labelstudio/src/pages/Interfaces/preview/PreviewSpinner.tsx",
  ],
  notes:
    "The Data Manager keeps components/Common/Spinner.jsx as a thin wrapper that renders this Spinner, because its SDK options spinner and spinnerSize are public embed API. The AudioUltra loaders and MediaLoader draw in a canvas where React can't render and stay as editor internals.",
});
