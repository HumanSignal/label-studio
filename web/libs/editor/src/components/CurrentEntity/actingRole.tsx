import { ArrowsLeftRightIcon } from "@humansignal/icons";
import type { AvatarBadgeProps } from "@humansignal/ui";

/**
 * Role names for the 2-char `acting_role` codes the backend stores on annotation history rows
 * when a user performs an action while acting as another role ("Act as").
 * Unknown / empty codes resolve to `null` so nothing is rendered for them.
 */
const ACTING_ROLE_NAMES: Record<string, string> = {
  AN: "Annotator",
  RE: "Reviewer",
  MA: "Manager",
  AD: "Administrator",
};

export const actingRoleLabel = (code?: string | null): string | null => {
  const name = code ? ACTING_ROLE_NAMES[code] : undefined;
  return name ? `Acting as ${name}` : null;
};

/** Badge colors follow the role colors of the Act as switcher (annotator blue, reviewer plum, manager kale, administrator blueberry). */
const ACTING_ROLE_VARIANTS: Record<string, "primary" | "plum" | "kale" | "blueberry"> = {
  AN: "primary",
  RE: "plum",
  MA: "kale",
  AD: "blueberry",
};

/** Avatar badge for a history row made while acting as another role; null for normal work and unknown codes. */
export const actingRoleBadge = (code?: string | null): AvatarBadgeProps | null => {
  const label = actingRoleLabel(code);
  if (!label || !code) return null;
  return {
    label,
    description: label.replace(/^Acting/, "acting"),
    "data-testid": "history-acting-role",
    variant: ACTING_ROLE_VARIANTS[code],
    position: "topLeft",
    shape: "pill",
    icon: <ArrowsLeftRightIcon />,
  };
};
