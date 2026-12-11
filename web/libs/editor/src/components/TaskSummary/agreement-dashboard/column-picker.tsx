/**
 * Column visibility picker for the Annotators × Dimensions table.
 *
 * The trigger button shows "Columns (X of Y)" with an animated chevron.
 * The dropdown contains:
 *   1. **All Columns** checkbox — selects / deselects every dimension at once.
 *   2. **Categoricals Only** checkbox — selects only categorical dimensions.
 *      Only shown when non-categorical dimensions are present.
 *   3. **Conflicts Only** checkbox — selects only dimensions with imperfect
 *      agreement. Automatically unchecks when the user changes any individual
 *      column selection.
 *   4. A search input to filter column names.
 *   5. Per-column checkboxes, immediately applied.
 */

import { Checkbox, Select } from "@humansignal/ui";
import { type SyntheticEvent, startTransition, useCallback, useMemo } from "react";
import type { DimensionInfo } from "./types";

/** Isolate header clicks from cmdk CommandItem selection (FIT-2761). */
const stopHeaderPropagation = (event: SyntheticEvent) => {
  event.stopPropagation();
};

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ColumnPickerProps {
  /** Total number of all dimensions (categorical + non-categorical) */
  totalDimensionCount: number;
  /** Number of columns currently shown after all filters */
  shownCount: number;
  /** All dimensions (categorical + non-categorical) */
  allDimensions: DimensionInfo[];
  visibleColumnIds: number[];
  onVisibleColumnsChange: (ids: number[]) => void;
  /** IDs of dimensions that have imperfect agreement scores */
  conflictingDimensionIds: number[];
  /** Whether any non-categorical dimensions exist — shows the "Categoricals Only" filter when true */
  hasNonCategoricalDimensions?: boolean;
  /** Whether a saved ground truth annotation exists for this task */
  hasExistingGt?: boolean;
  /** Whether predictions are included in agreement calculations */
  includePredictions?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const ColumnPicker = ({
  totalDimensionCount,
  shownCount,
  allDimensions,
  visibleColumnIds,
  onVisibleColumnsChange,
  conflictingDimensionIds,
  hasNonCategoricalDimensions,
  hasExistingGt,
  includePredictions = false,
}: ColumnPickerProps) => {
  const options = useMemo(
    () =>
      allDimensions.map((dim) => ({
        value: String(dim.dimensionId),
        label: dim.controlTag ? `${dim.name} (${dim.controlTag})` : dim.name,
      })),
    [allDimensions],
  );

  const stringValue = useMemo(() => visibleColumnIds.map(String), [visibleColumnIds]);

  const allSelected = allDimensions.length > 0 && visibleColumnIds.length === allDimensions.length;

  const categoricalDimensionIds = useMemo(
    () => allDimensions.filter((d) => d.isCategorical).map((d) => d.dimensionId),
    [allDimensions],
  );

  // "Categoricals Only" is active when visibleColumnIds exactly matches categorical dimension IDs
  const categoricalsOnlyActive = useMemo(() => {
    if (categoricalDimensionIds.length === 0 || visibleColumnIds.length !== categoricalDimensionIds.length)
      return false;
    const catSet = new Set(categoricalDimensionIds);
    return visibleColumnIds.every((id) => catSet.has(id));
  }, [visibleColumnIds, categoricalDimensionIds]);

  // "Conflicts Only" is active when visibleColumnIds exactly matches conflictingDimensionIds
  const conflictsOnlyActive = useMemo(() => {
    if (conflictingDimensionIds.length === 0 || visibleColumnIds.length !== conflictingDimensionIds.length)
      return false;
    const conflictSet = new Set(conflictingDimensionIds);
    return visibleColumnIds.every((id) => conflictSet.has(id));
  }, [visibleColumnIds, conflictingDimensionIds]);

  const applyVisibleColumns = useCallback(
    (ids: number[]) => {
      // Bulk visibility changes remount the agreement table; keep the Columns
      // dropdown interactive while React reconciles (FIT-2761 page freeze).
      startTransition(() => {
        onVisibleColumnsChange(ids);
      });
    },
    [onVisibleColumnsChange],
  );

  const handleCategoricalsOnlyToggle = useCallback(
    (event?: SyntheticEvent) => {
      if (event) stopHeaderPropagation(event);
      if (categoricalsOnlyActive) {
        applyVisibleColumns(allDimensions.map((d) => d.dimensionId));
      } else {
        applyVisibleColumns(categoricalDimensionIds);
      }
    },
    [categoricalsOnlyActive, allDimensions, categoricalDimensionIds, applyVisibleColumns],
  );

  const handleChange = useCallback(
    // ASSUMPTION: Select's onChange provides the selected string[] in multi mode,
    // but its TypeScript overload exposes a union with ChangeEvent. Cast is required.
    (selectedValues: string | string[] | unknown) => {
      const values = Array.isArray(selectedValues) ? selectedValues : [String(selectedValues)];
      applyVisibleColumns(values.map(Number));
    },
    [applyVisibleColumns],
  );

  const handleSelectAllToggle = useCallback(
    (event?: SyntheticEvent) => {
      if (event) stopHeaderPropagation(event);
      if (allSelected) {
        applyVisibleColumns([]);
      } else {
        applyVisibleColumns(allDimensions.map((d) => d.dimensionId));
      }
    },
    [allSelected, allDimensions, applyVisibleColumns],
  );

  const handleConflictsOnlyToggle = useCallback(
    (event?: SyntheticEvent) => {
      if (event) stopHeaderPropagation(event);
      if (conflictsOnlyActive) {
        // Uncheck: show all columns
        applyVisibleColumns(allDimensions.map((d) => d.dimensionId));
      } else {
        // Check: show only conflicting columns
        applyVisibleColumns(conflictingDimensionIds);
      }
    },
    [conflictsOnlyActive, allDimensions, conflictingDimensionIds, applyVisibleColumns],
  );

  const selectHeader = useMemo(
    () => (
      <div
        className="border-b border-neutral-border"
        onPointerDown={stopHeaderPropagation}
        onMouseDown={stopHeaderPropagation}
      >
        {/* All Columns */}
        <div className="rounded-4 text-neutral-content-subtle overflow-hidden p-tighter outline-none">
          <div className="w-full pl-tight pr-base py-tighter hover:bg-primary-emphasis-subtle rounded-4 duration-150 ease-out">
            <Checkbox checked={allSelected} onChange={() => handleSelectAllToggle()} className="w-full">
              All Columns
            </Checkbox>
          </div>
        </div>

        {/* Categoricals Only — only shown when non-categorical dimensions are present */}
        {/* TODO: re-enable when ready */}
        {/* {hasNonCategoricalDimensions && (
          <Tooltip title="Show only categorical dimensions (editable in ground truth mode)">
            <div
              className="rounded-4 text-neutral-content-subtle overflow-hidden p-tighter outline-none cursor-pointer"
              onClick={handleCategoricalsOnlyToggle}
            >
              <div className="flex gap-tight w-full pl-tight pr-base py-tighter hover:bg-primary-emphasis-subtle rounded-4 duration-150 ease-out">
                <Checkbox tabIndex={-1} checked={categoricalsOnlyActive} readOnly />
                <div className="w-full min-w-0 truncate">Supported types only</div>
              </div>
            </div>
          </Tooltip>
        )} */}

        {/* Conflicts Only — only shown when there are conflicting dimensions */}
        {/* TODO: re-enable when ready */}
        {/* {conflictingDimensionIds.length > 0 && (
          <Tooltip title="Show only columns where annotators disagree">
            <div
              className="rounded-4 text-neutral-content-subtle overflow-hidden p-tighter outline-none cursor-pointer"
              onClick={handleConflictsOnlyToggle}
            >
              <div className="flex gap-tight w-full pl-tight pr-base py-tighter hover:bg-primary-emphasis-subtle rounded-4 duration-150 ease-out">
                <Checkbox tabIndex={-1} checked={conflictsOnlyActive} readOnly />
                <div className="w-full min-w-0 truncate">Conflicts Only</div>
              </div>
            </div>
          </Tooltip>
        )} */}
      </div>
    ),
    [allSelected, handleSelectAllToggle],
  );

  return (
    <div className="flex items-center gap-tight w-full">
      {/* Submitted-annotations note — clarifies that drafts are not part of agreement */}
      <span className="inline-flex items-center text-label-small text-neutral-content-subtle leading-none whitespace-nowrap">
        {includePredictions
          ? "Agreement includes submitted annotations and predictions, not drafts"
          : "Agreement is only calculated for submitted annotations, not drafts"}
      </span>

      {/* Right cluster: conflict legend + columns dropdown */}
      <div className="ml-auto flex items-center gap-tight shrink-0">
        {/* Conflict legend — text-only; chip color (negative-content) communicates the "red" state */}
        <span className="inline-flex items-center text-label-small text-neutral-content-subtle leading-none whitespace-nowrap">
          {hasExistingGt
            ? "Items marked red show conflicts with ground truth"
            : "Items marked red show conflicts with most common answer"}
        </span>

        {/* Separator */}
        <span className="w-px h-4 bg-neutral-border" />

        {/* Columns multi-select */}
        <Select
          options={options}
          value={stringValue}
          multiple
          searchable
          searchPlaceholder="Search columns"
          header={selectHeader}
          onChange={handleChange}
          placeholder="Select Columns"
          isVirtualList={options.length > 30}
          renderSelected={() => (
            <span>
              Columns ({shownCount} of {totalDimensionCount})
            </span>
          )}
          contentClassName="w-64"
        />
      </div>
    </div>
  );
};
