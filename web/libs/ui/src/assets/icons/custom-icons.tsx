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

/** An annotation draft: an incomplete box (the Annotating task state). */
export const AnnotationDraftIcon = customIcon(
  "AnnotationDraftIcon",
  <>
    <path d="M7 5.25H17M19.25 7V17" {...stroke} />
    <path d="M9.75 18.75H10.3125M14.25 18.75H13.6875M5.25 9.75V10.3125M5.25 14.25V13.6875" {...roundStroke} />
    <rect x="3" y="3" width="4" height="4" rx="1" {...stroke} />
    <rect x="17" y="3" width="4" height="4" rx="1" {...stroke} />
    <rect x="17" y="17" width="4" height="4" rx="1" {...stroke} />
    <rect x="3" y="17" width="4" height="4" rx="1" {...stroke} />
  </>,
);

/** A submitted annotation was updated. */
export const AnnotationUpdatedIcon = customIcon(
  "AnnotationUpdatedIcon",
  <>
    {boxFrame}
    <path d="M13.6975 10.6421H15.7346V8.60498" {...roundStroke} />
    <path
      d="M15.7347 10.6422L14.5345 9.44196C13.8394 8.74693 12.8983 8.35393 11.9154 8.34821C10.9325 8.34249 9.98692 8.72451 9.28381 9.41141"
      {...roundStroke}
    />
    <path d="M10.3024 13.3582H8.26526V15.3953" {...roundStroke} />
    <path
      d="M8.26526 13.3582L9.46545 14.5584C10.1605 15.2534 11.1016 15.6464 12.0845 15.6521C13.0674 15.6578 14.013 15.2758 14.7161 14.5889"
      {...roundStroke}
    />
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

/** A model prediction: the sparkles. Also the prediction count in the Data Manager. */
export const AnnotationPredictionIcon = customIcon(
  "AnnotationPredictionIcon",
  <>
    <path
      d="M7.344 11.0759L3.93322 9.81907C3.83917 9.78435 3.75803 9.72165 3.70071 9.6394C3.6434 9.55715 3.61267 9.4593 3.61267 9.35905C3.61267 9.2588 3.6434 9.16096 3.70071 9.07871C3.75803 8.99646 3.83917 8.93376 3.93322 8.89904L7.344 7.64221L8.60082 4.23144C8.63554 4.13739 8.69825 4.05624 8.7805 3.99893C8.86275 3.94162 8.96059 3.91089 9.06084 3.91089C9.16109 3.91089 9.25893 3.94162 9.34118 3.99893C9.42343 4.05624 9.48613 4.13739 9.52085 4.23144L10.7777 7.64221L14.1885 8.89904C14.2825 8.93376 14.3636 8.99646 14.421 9.07871C14.4783 9.16096 14.509 9.2588 14.509 9.35905C14.509 9.4593 14.4783 9.55715 14.421 9.6394C14.3636 9.72165 14.2825 9.78435 14.1885 9.81907L10.7777 11.0759L9.52085 14.4867C9.48613 14.5807 9.42343 14.6619 9.34118 14.7192C9.25893 14.7765 9.16109 14.8072 9.06084 14.8072C8.96059 14.8072 8.86275 14.7765 8.7805 14.7192C8.69825 14.6619 8.63554 14.5807 8.60082 14.4867L7.344 11.0759Z"
      {...roundStroke}
    />
    <path
      d="M15.5016 18.0338L12.9864 17.1069C12.917 17.0813 12.8572 17.0351 12.8149 16.9744C12.7727 16.9138 12.75 16.8416 12.75 16.7677C12.75 16.6938 12.7727 16.6216 12.8149 16.561C12.8572 16.5003 12.917 16.4541 12.9864 16.4285L15.5016 15.5016L16.4285 12.9864C16.4541 12.917 16.5003 12.8572 16.561 12.8149C16.6216 12.7727 16.6938 12.75 16.7677 12.75C16.8416 12.75 16.9138 12.7727 16.9744 12.8149C17.0351 12.8572 17.0813 12.917 17.1069 12.9864L18.0338 15.5016L20.549 16.4285C20.6184 16.4541 20.6782 16.5003 20.7205 16.561C20.7627 16.6216 20.7854 16.6938 20.7854 16.7677C20.7854 16.8416 20.7627 16.9138 20.7205 16.9744C20.6782 17.0351 20.6184 17.0813 20.549 17.1069L18.0338 18.0338L17.1069 20.549C17.0813 20.6184 17.0351 20.6782 16.9744 20.7205C16.9138 20.7627 16.8416 20.7854 16.7677 20.7854C16.6938 20.7854 16.6216 20.7627 16.561 20.7205C16.5003 20.6782 16.4541 20.6184 16.4285 20.549L15.5016 18.0338Z"
      {...roundStroke}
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
