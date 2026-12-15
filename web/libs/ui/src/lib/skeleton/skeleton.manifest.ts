import { defineManifest } from "../../ds-manifest";

export default defineManifest({
  name: "Skeleton",
  tier: 1,
  category: "Feedback",
  exports: ["Skeleton"],
  intent: ["A layout still loading"],
  use_when: "Placeholder blocks in the shape of the content that is about to appear.",
  never_when: ["An action in progress (use Spinner)", "Grey divs with a pulse class"],
  replaces: ["css:a local shimmer or pulse @keyframes on grey blocks"],
  retired: ["services/lso/web/libs/datamanager/src/components/Common/SkeletonLoader/SkeletonLoader.tsx"],
});
