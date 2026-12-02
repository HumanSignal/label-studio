import {
  type ChangeEvent,
  type FC,
  type FocusEvent,
  type KeyboardEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";
import { CaretLeftIcon, CaretLineLeftIcon, CaretLineRightIcon, CaretRightIcon } from "@humansignal/icons";
import { Button, ButtonGroup } from "../button/button";
import { Input } from "../input/input";
import { Select } from "../select/select";
import { Typography } from "../typography/typography";
import styles from "./pagination.module.css";
import { type ControlSize, controlIconWeight } from "../../ds-manifest/control-sizes";

export interface PaginationProps {
  /** Current page number (1-indexed) */
  currentPage: number;
  /** Total number of pages */
  totalPages: number;
  /** Current page size (items per page) */
  pageSize: number;
  /** Total number of items */
  totalItems: number;
  /** Options for page size selector */
  pageSizeOptions?: number[];
  /** Label to display (e.g., "Projects") */
  label?: string;
  /** Height preset shared by the buttons, page field and page size selector */
  size?: ControlSize;
  /** Whether to allow direct page number input */
  allowInput?: boolean;
  /** Whether to show first/last page buttons */
  allowRewind?: boolean;
  /** Whether the component is disabled */
  disabled?: boolean;
  /** Whether to show even when only 1 page */
  alwaysVisible?: boolean;
  /** Whether to show the label with item range */
  showLabel?: boolean;
  /** Whether to show the page size selector */
  showPageSize?: boolean;
  /** Callback when first page is clicked */
  onFirstPage?: () => void;
  /** Callback when previous page is clicked */
  onPreviousPage?: () => void;
  /** Callback when next page is clicked */
  onNextPage?: () => void;
  /** Callback when last page is clicked */
  onLastPage?: () => void;
  /** Callback when page number changes (via input or navigation) */
  onPageChange?: (page: number) => void;
  /** Callback when page size changes */
  onPageSizeChange?: (pageSize: number) => void;
}

const clamp = (value: number, min: number, max: number): number => {
  return Math.min(Math.max(value, min), max);
};

export const Pagination: FC<PaginationProps> = ({
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  pageSizeOptions = [10, 20, 50, 100],
  label,
  size = "medium",
  allowInput = true,
  allowRewind = true,
  disabled = false,
  alwaysVisible = false,
  showLabel = true,
  showPageSize = true,
  onFirstPage,
  onPreviousPage,
  onNextPage,
  onLastPage,
  onPageChange,
  onPageSizeChange,
}) => {
  // What the user is typing in the page field; null while the field shows "N of M".
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  // Set when Escape leaves the field, so the blur it causes discards the draft instead of committing it.
  const cancelEditRef = useRef(false);

  // With `alwaysVisible`, an empty list still shows "1 of 1".
  const maxPages = alwaysVisible && totalPages === 0 ? 1 : totalPages;
  const isFirst = currentPage === 1;
  const isLast = currentPage >= maxPages;

  const visibleItems = useMemo(() => {
    const start = pageSize * currentPage - pageSize + 1;
    const end = Math.min(start + pageSize - 1, totalItems);

    return {
      start: clamp(start, 1, totalItems),
      end: clamp(end, 1, totalItems),
    };
  }, [currentPage, pageSize, totalItems]);

  // Navigation only reports the new page; the parent owns the page state.
  const handleFirstPage = useCallback(() => {
    if (disabled || isFirst) return;
    onPageChange?.(1);
    onFirstPage?.();
  }, [disabled, isFirst, onFirstPage, onPageChange]);

  const handlePreviousPage = useCallback(() => {
    if (disabled || isFirst) return;
    onPageChange?.(currentPage - 1);
    onPreviousPage?.();
  }, [disabled, isFirst, currentPage, onPreviousPage, onPageChange]);

  const handleNextPage = useCallback(() => {
    if (disabled || isLast) return;
    onPageChange?.(currentPage + 1);
    onNextPage?.();
  }, [disabled, isLast, currentPage, onNextPage, onPageChange]);

  const handleLastPage = useCallback(() => {
    if (disabled || isLast) return;
    onPageChange?.(maxPages);
    onLastPage?.();
  }, [disabled, isLast, maxPages, onLastPage, onPageChange]);

  const commitDraft = useCallback(() => {
    if (draft === null) return;
    setDraft(null);

    const result = Number.parseInt(draft, 10);
    // A blank field falls back to the current page.
    if (Number.isNaN(result)) return;

    const page = clamp(result, 1, maxPages);
    if (page !== currentPage) onPageChange?.(page);
  }, [draft, maxPages, currentPage, onPageChange]);

  const handleInputChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setDraft(e.target.value.replace(/\D/g, ""));
  }, []);

  const handleInputFocus = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      if (!allowInput) return;
      setDraft(String(currentPage));
      e.target.select();
    },
    [allowInput, currentPage],
  );

  const handleInputBlur = useCallback(() => {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      setDraft(null);
      return;
    }
    commitDraft();
  }, [commitDraft]);

  // Enter commits and Escape discards, both by leaving the field, so the blur handler is the only place that commits.
  const handleInputKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      cancelEditRef.current = true;
      e.currentTarget.blur();
    }
  }, []);

  const handlePageSizeChange = useCallback(
    (option: unknown) => {
      // Select can return the option object or just the value
      const value = option && typeof option === "object" && "value" in option ? option.value : option;
      onPageSizeChange?.(Number(value));
    },
    [onPageSizeChange],
  );

  const pageSizeSelectOptions = useMemo(() => {
    return pageSizeOptions.map((option) => ({
      value: option,
      label: `${option} per page`,
    }));
  }, [pageSizeOptions]);

  const currentPageSizeOption = useMemo(() => {
    return pageSizeSelectOptions.find((opt) => opt.value === pageSize) || pageSizeSelectOptions[0];
  }, [pageSize, pageSizeSelectOptions]);

  // Don't render if only 1 page and not alwaysVisible
  if (!alwaysVisible && totalPages <= 1) {
    return null;
  }

  // Buttons size their own icons; only the stroke follows the control size.
  const iconProps = { weight: controlIconWeight(size) } as const;

  return (
    <div className={styles.container} data-testid="pagination">
      {label && showLabel && (
        <div className={styles.labels}>
          <Typography size={size} className="text-neutral-content-subtler">
            {totalItems} {label}
          </Typography>
          <div className={styles["bullet-divider"]}>•</div>
          <Typography size={size} className="text-neutral-content-subtler">
            {label}: {visibleItems.start} - {visibleItems.end}
          </Typography>
        </div>
      )}
      <div className={styles.navigation}>
        <ButtonGroup>
          {allowRewind && (
            <Button
              variant="neutral"
              look="outlined"
              size={size}
              onClick={handleFirstPage}
              disabled={disabled || isFirst}
              aria-label="First page"
              tooltip="First page"
              data-testid="pagination-first"
              icon={<CaretLineLeftIcon {...iconProps} />}
            />
          )}
          <Button
            variant="neutral"
            look="outlined"
            size={size}
            onClick={handlePreviousPage}
            disabled={disabled || isFirst}
            aria-label="Previous page"
            tooltip="Previous page"
            data-testid="pagination-previous"
            icon={<CaretLeftIcon {...iconProps} />}
          />
          {/* A label forwards a click anywhere in the field (padding, "of N") to the input. */}
          <label className={clsx(styles["page-slot"], !allowInput && styles["page-slot-static"])}>
            <Input
              size={size}
              wrapperClassName={styles["page-input"]}
              className={editing ? styles["page-input-native"] : styles["page-input-display"]}
              // Display mode hugs the number so "N of M" centers as one unit.
              style={editing ? undefined : { width: `${String(currentPage).length}ch` }}
              inputMode="numeric"
              autoComplete="off"
              aria-label="Page number"
              data-testid="pagination-page-input"
              value={draft ?? String(currentPage)}
              readOnly={!allowInput}
              tabIndex={allowInput ? undefined : -1}
              disabled={disabled}
              onChange={handleInputChange}
              onKeyDown={handleInputKeyDown}
              onFocus={handleInputFocus}
              onBlur={handleInputBlur}
              trailing={editing ? undefined : <span className={styles["page-total"]}>of {maxPages}</span>}
            />
          </label>
          <Button
            variant="neutral"
            look="outlined"
            size={size}
            onClick={handleNextPage}
            disabled={disabled || isLast}
            aria-label="Next page"
            tooltip="Next page"
            data-testid="pagination-next"
            icon={<CaretRightIcon {...iconProps} />}
          />
          {allowRewind && (
            <Button
              variant="neutral"
              look="outlined"
              size={size}
              onClick={handleLastPage}
              disabled={disabled || isLast}
              aria-label="Last page"
              tooltip="Last page"
              data-testid="pagination-last"
              icon={<CaretLineRightIcon {...iconProps} />}
            />
          )}
        </ButtonGroup>
      </div>
      {pageSizeOptions.length > 0 && showPageSize && (
        <div className={styles["page-size"]}>
          <Select
            size={size}
            disabled={disabled}
            value={currentPageSizeOption}
            options={pageSizeSelectOptions}
            onChange={handlePageSizeChange}
          />
        </div>
      )}
    </div>
  );
};
