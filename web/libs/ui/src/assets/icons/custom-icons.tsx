/**
 * Custom icons drawn for HumanSignal in the Phosphor style, for things Phosphor has no icon for.
 *
 * They are built on Phosphor's IconBase, so they take the same props as any Phosphor icon (size, weight, color,
 * mirrored) and follow IconContext. The drawings come from design on a 24px grid with a 1.5px stroke; scaling them
 * onto Phosphor's 256 grid makes that stroke 16, the width of Phosphor's regular weight. One outline drawing serves
 * every weight.
 *
 * Name them `<Thing>Icon`, never `Icon<Thing>`: the design-system check treats `Icon*` names as legacy icons.
 */
import { forwardRef, type ReactElement, type ReactNode } from "react";
import { IconBase, type IconProps, type IconWeight } from "./icons";

const SCALE = 256 / 24;
const WEIGHTS: IconWeight[] = ["thin", "light", "regular", "bold", "fill", "duotone"];

const stroke = { stroke: "currentColor", strokeWidth: 1.5, fill: "none" } as const;
const roundStroke = { ...stroke, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function customIcon(displayName: string, drawing: ReactNode) {
  const glyph: ReactElement = <g transform={`scale(${SCALE})`}>{drawing}</g>;
  const weights = new Map<IconWeight, ReactElement>(WEIGHTS.map((weight) => [weight, glyph]));
  const Icon = forwardRef<SVGSVGElement, IconProps>((props, ref) => (
    <IconBase ref={ref} {...props} weights={weights} />
  ));
  Icon.displayName = displayName;
  return Icon;
}

/** A box with corner handles: the frame shared by the annotation icons. */
const boxFrame = (
  <>
    <path d="M7 5H17M7 19H17M19 7V17M5 7V17" {...stroke} />
    <rect x="3" y="3" width="4" height="4" rx="1" {...stroke} />
    <rect x="17" y="3" width="4" height="4" rx="1" {...stroke} />
    <rect x="17" y="17" width="4" height="4" rx="1" {...stroke} />
    <rect x="3" y="17" width="4" height="4" rx="1" {...stroke} />
  </>
);

/** An annotation was submitted; also the annotation count in the Data Manager. */
export const AnnotationSubmittedIcon = customIcon("AnnotationSubmittedIcon", boxFrame);

/** A submitted annotation was updated. */
export const AnnotationUpdatedIcon = customIcon(
  "AnnotationUpdatedIcon",
  <>
    {boxFrame}
    <path d="M8.789 12.432L10.716 14.358L15.211 9.863" {...roundStroke} />
  </>,
);

/** An annotation was propagated to other tasks. */
export const AnnotationPropagatedIcon = customIcon(
  "AnnotationPropagatedIcon",
  <>
    <path d="M6 7.067V18H16.806M8.042 5.086H16.806M18.787 15.95V7.067" {...roundStroke} />
    <path d="M15 21H3V9" {...roundStroke} />
    <rect x="4" y="3" width="4" height="4" rx="1" {...stroke} />
    <rect x="16.787" y="3.086" width="4" height="4" rx="1" {...stroke} />
    <rect x="16.787" y="16" width="4" height="4" rx="1" {...stroke} />
  </>,
);

/** An annotation that came from a model prediction; also the prediction count in the Data Manager. */
export const AnnotationPredictionIcon = customIcon(
  "AnnotationPredictionIcon",
  <>
    {boxFrame}
    <path
      d="M11.029 12.971L9.099 12.26C9.046 12.241 9 12.205 8.968 12.159C8.935 12.112 8.918 12.057 8.918 12C8.918 11.943 8.935 11.888 8.968 11.841C9 11.795 9.046 11.759 9.099 11.74L11.029 11.029L11.74 9.099C11.759 9.046 11.795 9 11.841 8.968C11.888 8.935 11.943 8.918 12 8.918C12.057 8.918 12.112 8.935 12.159 8.968C12.205 9 12.241 9.046 12.26 9.099L12.971 11.029L14.901 11.74C14.954 11.759 15 11.795 15.032 11.841C15.065 11.888 15.082 11.943 15.082 12C15.082 12.057 15.065 12.112 15.032 12.159C15 12.205 14.954 12.241 14.901 12.26L12.971 12.971L12.26 14.901C12.241 14.954 12.205 15 12.159 15.032C12.112 15.065 12.057 15.082 12 15.082C11.943 15.082 11.888 15.065 11.841 15.032C11.795 15 11.759 14.954 11.74 14.901L11.029 12.971Z"
      fill="currentColor"
    />
  </>,
);

/** A chat bubble with an exclamation mark: unresolved comments. */
export const ChatCircleWarningIcon = customIcon(
  "ChatCircleWarningIcon",
  <>
    <path
      d="M7.493 19.792C9.384 20.886 11.608 21.255 13.751 20.831C15.893 20.406 17.808 19.217 19.139 17.485C20.47 15.753 21.125 13.596 20.983 11.416C20.84 9.236 19.91 7.183 18.366 5.638C16.821 4.094 14.768 3.164 12.588 3.021C10.408 2.879 8.251 3.534 6.519 4.865C4.787 6.196 3.598 8.111 3.173 10.253C2.749 12.396 3.118 14.62 4.212 16.51L3.039 20.012C2.995 20.144 2.989 20.286 3.021 20.422C3.053 20.557 3.122 20.681 3.221 20.78C3.319 20.878 3.443 20.947 3.579 20.979C3.714 21.011 3.856 21.005 3.988 20.961L7.493 19.792Z"
      {...roundStroke}
    />
    <path d="M12 11.721V7.971" {...roundStroke} />
    <circle cx="12" cy="15.096" r="0.9375" fill="currentColor" />
  </>,
);
