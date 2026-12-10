import { Spinner as DSSpinner } from "@humansignal/ui";
import { inject } from "mobx-react";

const injector = inject(({ store }) => {
  return {
    SDK: store?.SDK,
  };
});

// The Data Manager's own size names, kept for the SDK's spinnerSize option.
const DS_SIZES = { small: "small", middle: "medium", medium: "medium", large: "large" };
const SDK_SIZES = { small: "small", medium: "middle", large: "large" };
const DEFAULT_PX = { small: 16, medium: 32, large: 64 };

/** The design-system Spinner, or the embedder's own when the SDK passes `spinner`. */
export const Spinner = injector(({ SDK, visible = true, size, fill = false, className }) => {
  if (!visible) return null;

  const dsSize = DS_SIZES[size] ?? "medium";
  const ExternalSpinner = SDK?.spinner;

  if (ExternalSpinner) {
    const px = SDK?.spinnerSize?.[SDK_SIZES[dsSize]] ?? DEFAULT_PX[dsSize];
    const spinner = (
      <div className={fill ? undefined : className} style={{ width: px, height: px }}>
        <ExternalSpinner size={px} />
      </div>
    );

    if (!fill) return spinner;
    return (
      <div className={["flex h-full w-full items-center justify-center", className].filter(Boolean).join(" ")}>
        {spinner}
      </div>
    );
  }

  return <DSSpinner size={dsSize} fill={fill} className={className} />;
});
