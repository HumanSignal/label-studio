import type { MouseEventHandler } from "react";

import { IconCommentLinkTo, PaperPlaneRightIcon } from "@humansignal/icons";
import { Button } from "@humansignal/ui";

export const CommentFormButtons = ({
  region,
  linking,
  onLinkTo,
}: {
  region: any;
  linking: boolean;
  onLinkTo?: MouseEventHandler<HTMLElement>;
}) => (
  <div className="flex items-center justify-end gap-tight">
    {onLinkTo && !region && (
      <Button
        type="button"
        variant={linking ? "primary" : "neutral"}
        look={linking ? "outlined" : "ghost"}
        aria-label="Link to..."
        tooltip="Link to..."
        onClick={onLinkTo}
        leading={<IconCommentLinkTo />}
      />
    )}
    <Button
      type="submit"
      variant="primary"
      look="ghost"
      aria-label="Submit comment"
      leading={<PaperPlaneRightIcon size={18} weight="bold" />}
    />
  </div>
);
