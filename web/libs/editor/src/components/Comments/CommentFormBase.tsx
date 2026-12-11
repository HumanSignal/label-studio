import { type FC, type FocusEvent, type FormEvent, type KeyboardEvent, useCallback, useRef } from "react";
import { PaperPlaneRightIcon } from "@humansignal/icons";
import { Button, TextArea } from "@humansignal/ui";
import { observer } from "mobx-react";
import { cn } from "../../utils/bem";
import { isMacOS } from "../../utils/utilities";

export type CommentFormProps = {
  value?: string;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onBlur?: (e: FocusEvent) => void;
  inline?: boolean;
  rows?: number;
  maxRows?: number;
  classifications?: object | null;
};

const ROW_HEIGHT = 40;

export const isSubmitShortcut = (event: KeyboardEvent) =>
  event.key === "Enter" && (event.ctrlKey || (isMacOS() && event.metaKey));

export const CommentFormBase: FC<CommentFormProps> = observer(
  ({ value = "", inline = true, onChange, onSubmit, onBlur, rows = 1, maxRows = 4, classifications }) => {
    const textAreaRef = useRef<HTMLTextAreaElement>(null);

    const submitHandler = useCallback(
      async (e?: FormEvent) => {
        e?.preventDefault?.();

        if (!textAreaRef.current) return;

        const comment = textAreaRef.current.value.trim();

        if (!comment && !classifications) return;

        onSubmit?.(comment);
      },
      [onSubmit],
    );

    const onKeyDown = useCallback(
      (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!inline || !isSubmitShortcut(event)) return;

        const comment = event.currentTarget.value.trim();
        if (!comment) return;

        onSubmit?.(comment);
      },
      [inline, onSubmit],
    );

    return (
      <form
        className={`${cn("comment-form").mod({ inline }).toClassName()} flex items-start gap-tight`}
        onSubmit={submitHandler}
      >
        <TextArea
          ref={textAreaRef}
          name="comment"
          placeholder="Add a comment"
          aria-label="TextArea Input"
          data-testid="textarea-input"
          defaultValue={value}
          rows={rows}
          autosize
          maxHeight={ROW_HEIGHT * Math.max(maxRows - 1, 1)}
          wrapperClassName="min-w-0 flex-1"
          onChange={(e) => onChange?.(e.target.value || "")}
          onKeyDown={onKeyDown}
          onBlur={(e) => onBlur?.(e)}
        />
        <Button
          type="submit"
          aria-label="Submit comment"
          variant="neutral"
          look="ghost"
          leading={<PaperPlaneRightIcon size={18} weight="bold" />}
        />
      </form>
    );
  },
);
