import { type FC, type MouseEventHandler, useCallback, useEffect, useRef, useState, useMemo } from "react";
import { observer } from "mobx-react";

import { LINK_COMMENT_MODE } from "../../../stores/Annotation/LinkingModes";
import { CommentBase } from "../../../stores/Comment/Comment";
import { TextArea } from "@humansignal/ui";
import { cn } from "../../../utils/bem";

import { LinkState } from "./LinkState";
import "./CommentForm.prefix.css";
import { NewTaxonomy } from "../../../components/NewTaxonomy/NewTaxonomy";
import { TaxonomyEcho466 } from "../../../components/TaxonomyEcho466/TaxonomyEcho466";
import type { TaxonomyPath } from "../../../components/NewTaxonomy/NewTaxonomy";
import { FF_ECHO_466_TAXONOMY_ANTD_REMOVAL } from "@humansignal/core/lib/utils/feature-flags";
import { isFF } from "../../../utils/feature-flags";
import { isSubmitShortcut } from "../CommentFormBase";
import { CommentFormButtons } from "./CommentFormButtons";
import { taxonomyPathsToSelectedItems, COMMENT_TAXONOMY_OPTIONS } from "../../../utils/commentClassification";

export type CommentFormProps = {
  commentStore: any;
  annotationStore: any;
  inline?: boolean;
};

const ROWS = 1;
const MAX_HEIGHT = 120;

export const CommentForm: FC<CommentFormProps> = observer(({ commentStore, annotationStore, inline = true }) => {
  const formRef = useRef<HTMLFormElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const clearTooltipMessage = () => commentStore.setTooltipMessage("");
  const globalLinking = annotationStore.selected && annotationStore.selected.linkingMode === LINK_COMMENT_MODE;
  const [linkingComment, setLinkingComment] = useState();

  const getCurrentComment = useCallback(
    (mayCreate = true) => {
      let currentComment = commentStore.commentInProgress;
      if (!currentComment && mayCreate) {
        currentComment = CommentBase.create({ text: "" }, { annotationStore: commentStore.annotationStore });
        commentStore.setCurrentComment(currentComment);
      }
      return currentComment;
    },
    [commentStore],
  );

  const updateComment = useCallback(
    (comment: string) => {
      const currentComment = getCurrentComment();
      currentComment.setText(comment);
    },
    [commentStore, annotationStore],
  );

  const linkToHandler: MouseEventHandler<HTMLElement> = useCallback(
    (e) => {
      e?.preventDefault?.();
      const globalLinking = annotationStore.selected && annotationStore.selected.linkingMode === LINK_COMMENT_MODE;
      if (globalLinking) {
        annotationStore.selected.stopLinkingMode();
        return;
      }
      const currentComment = getCurrentComment();
      setLinkingComment(currentComment);
      annotationStore.selected.startLinkingMode(LINK_COMMENT_MODE, currentComment);
    },
    [commentStore, annotationStore],
  );

  const onSubmit = useCallback(
    async (e?: any) => {
      e?.preventDefault?.();

      if (!formRef.current || commentStore.loading === "addComment") return;

      const currentComment = getCurrentComment(false);
      const text = currentComment?.text;
      const regionRef = currentComment?.regionRef;
      const classifications = currentComment?.classifications;

      if (!text.trim() && !classifications) return;

      try {
        commentStore.setCurrentComment(undefined);

        const commentProps = {
          text,
          regionRef,
          classifications,
        };
        await commentStore.addComment(commentProps);
      } catch (err) {
        commentStore.setCurrentComment(currentComment);
        console.error(err);
      }
    },
    [commentStore, annotationStore],
  );

  useEffect(() => {
    return () => clearTooltipMessage();
  }, []);

  useEffect(() => {
    commentStore.tooltipMessage && textAreaRef.current?.focus({ preventScroll: true });
  }, [commentStore.tooltipMessage]);

  useEffect(() => {
    commentStore.setInputRef(textAreaRef);
    commentStore.setCommentFormSubmit(() => onSubmit());
  }, [commentStore]);

  const currentLinkingComment = annotationStore.selected.currentLinkingMode?.comment;
  const currentComment = getCurrentComment();
  const { text = "", regionRef, classifications } = currentComment || {};
  const { region, result } = regionRef || {};
  const linking = !!linkingComment && currentLinkingComment === linkingComment && globalLinking;
  const hasLinkState = linking || region;
  const selections = useMemo(() => taxonomyPathsToSelectedItems(classifications?.default?.values), [classifications]);
  const classificationsItems = commentStore.commentClassificationsItems;

  const updateCommentClassifications = useCallback(
    (classifications: object | null) => {
      const currentComment = getCurrentComment();
      currentComment.setClassifications(classifications);
    },
    [getCurrentComment],
  );

  const taxonomyOnChange = useCallback(
    async (_: Node, values: TaxonomyPath[]) => {
      const newClassifications =
        values.length > 0
          ? {
              default: {
                type: "taxonomy",
                values,
              },
            }
          : null;
      updateCommentClassifications(newClassifications);
    },
    [updateCommentClassifications],
  );

  return (
    <form
      ref={formRef}
      className={cn("comment-form-new").mod({ inline, linked: !!region }).toClassName()}
      onSubmit={onSubmit}
    >
      <div className={cn("comment-form-new").elem("text-row").toClassName()}>
        <TextArea
          ref={textAreaRef}
          name="comment"
          placeholder="Add a comment"
          aria-label="TextArea Input"
          data-testid="textarea-input"
          value={text}
          rows={ROWS}
          autosize
          maxHeight={MAX_HEIGHT}
          wrapperClassName="min-w-0 flex-1"
          onChange={(e) => updateComment(e.target.value)}
          onKeyDown={inline ? (e) => isSubmitShortcut(e) && onSubmit() : undefined}
          onBlur={clearTooltipMessage}
        />
        {classificationsItems.length === 0 && (
          <CommentFormButtons region={region} linking={linking} onLinkTo={linkToHandler} />
        )}
      </div>
      {classificationsItems.length > 0 && (
        <div className={cn("comment-form-new").elem("classifications-row").toClassName()}>
          <div className={cn("comment-form-new").elem("category-selector").toClassName()}>
            {isFF(FF_ECHO_466_TAXONOMY_ANTD_REMOVAL) ? (
              <TaxonomyEcho466
                selected={selections}
                items={classificationsItems}
                onChange={taxonomyOnChange}
                options={COMMENT_TAXONOMY_OPTIONS}
                isEditable
              />
            ) : (
              <NewTaxonomy
                selected={selections}
                items={classificationsItems}
                onChange={taxonomyOnChange}
                options={COMMENT_TAXONOMY_OPTIONS}
                isEditable
              />
            )}
          </div>
          <CommentFormButtons region={region} linking={linking} onLinkTo={linkToHandler} />
        </div>
      )}
      {hasLinkState && (
        <div className={cn("comment-form-new").elem("link-state").toClassName()}>
          <LinkState linking={linking} region={region} result={result} onUnlink={currentComment?.unsetLink} />
        </div>
      )}
      {commentStore.tooltipMessage && (
        <div className={cn("comment-form-new").elem("tooltipMessage").toClassName()}>{commentStore.tooltipMessage}</div>
      )}
    </form>
  );
});
