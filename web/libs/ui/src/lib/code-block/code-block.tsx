import { Button, cnm } from "@humansignal/ui";
import { CheckIcon, CopyIcon } from "@humansignal/icons";
import styles from "./code-block.module.css";
import { useCopyText } from "@humansignal/core/lib/hooks/useCopyText";

export function CodeBlock({
  code,
  className,
  variant = "neutral",
  allowCopy,
}: {
  title?: string;
  description?: string;
  code: string;
  className?: string;
  variant?: "neutral" | "warning" | "negative";
  allowCopy?: boolean;
}) {
  const variantStyles = {
    neutral: "bg-neutral-surface border-neutral-border",
    warning: "bg-warning-background border-warning-border-subtle",
    negative: "bg-negative-background border-negative-border-subtle",
  };

  const [copyCode, isCopied] = useCopyText();

  return (
    <div
      className={cnm(
        "relative p-3 rounded-small border border-neutral-border text-14 text-neutral-content overflow-y-auto",
        "scrollbar-thin scrollbar-thumb-neutral-border-bold scrollbar-track-transparent",
        variantStyles[variant],
        styles["code-block-shadow"],
        className,
      )}
    >
      <pre className={cnm("whitespace-pre-wrap", allowCopy && "pr-widest")}>{code.trim()}</pre>
      {allowCopy && (
        <Button
          type="button"
          size="small"
          look="ghost"
          variant="neutral"
          className="absolute top-1 right-2"
          onClick={() => copyCode(code)}
          aria-label="Copy"
        >
          {isCopied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      )}
    </div>
  );
}
