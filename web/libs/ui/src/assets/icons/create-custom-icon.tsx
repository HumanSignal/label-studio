import { forwardRef, type ReactElement, type ReactNode } from "react";
import { IconBase, type IconProps, type IconWeight } from "./icons";

const SCALE = 256 / 24;
const WEIGHTS: IconWeight[] = ["thin", "light", "regular", "bold", "fill", "duotone"];

export function customIcon(displayName: string, drawing: ReactNode) {
  const glyph: ReactElement = <g transform={`scale(${SCALE})`}>{drawing}</g>;
  const weights = new Map<IconWeight, ReactElement>(WEIGHTS.map((weight) => [weight, glyph]));
  const Icon = forwardRef<SVGSVGElement, IconProps>((props, ref) => (
    <IconBase ref={ref} {...props} weights={weights} />
  ));
  Icon.displayName = displayName;
  return Icon;
}
