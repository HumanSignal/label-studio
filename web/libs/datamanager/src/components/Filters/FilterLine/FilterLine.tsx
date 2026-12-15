import React from "react";
import { observer } from "mobx-react";
import { FormControl, useFormRows, useFormValue } from "@humansignal/app-common/forms";
import { cn } from "../../../utils/bem";
import { Button, Tooltip, Typography } from "@humansignal/ui";
import { PlusIcon, XIcon } from "@humansignal/icons";
import { FilterDropdown } from "../FilterDropdown";
import "./FilterLine.prefix.css";
import { FilterOperation } from "./FilterOperation";
import { ColumnPicker, ColumnPickerOptionContent, RECENT_COLUMN_PREFIX } from "../../Common/ColumnPicker";
import { REVIEW_INDICATOR_CHILD_ALIASES } from "../../../stores/Tabs/tab_filter";
import { findChildFilterType } from "../../../stores/Tabs/child_filter_types";
import type { FiltersForm } from "../filters-form";

const RECENTS_AUTOSAVE_DELAY_MS = 500;
/** Chrome action icons in the Filters pane (remove, add child, pin/unpin). */
export const FILTER_CHROME_ICON_SIZE = 20;

export const isFilterEditingDisabled = (field: any) => field?.disabled || field?.filter_available === false;

/** Title-case label for the shared view conjunction ("and" | "or"). */
export const formatConjunctionLabel = (conjunction: string) => (conjunction === "or" ? "Or" : "And");

export const UnavailableFilterNotice = ({ reason }: { reason: string }) => (
  <Typography
    as="div"
    variant="body"
    size="smallest"
    role="status"
    className={cn("filterLine").elem("unavailable").toClassName()}
  >
    {reason}
  </Typography>
);

/** Child filters hold on the same review, annotation or prediction as their parent filter, not on any one of the task. */
export const childFilterScopeHint = (field: any) => {
  if (field?.isReviewsFilterColumn) return "Applies to the same review as the filter above";
  if (field?.isAnnotationResultsFilterColumn) {
    return `Applies to the same ${field.id.includes("predictions_") ? "prediction" : "annotation"} as the filter above`;
  }
  return null;
};

const ConjunctionLabel = ({ children }: { children: React.ReactNode }) => (
  <Typography as="span" variant="body" size="smaller" className="block w-full text-right">
    {children}
  </Typography>
);

/**
 * Row 1: editable And/Or (shared across all top-level filters).
 * Rows 2+: static text matching the conjunction — avoids a disabled Select that looks broken.
 */
const Conjunction = ({ index, form, disabled }: { index: number; form: FiltersForm; disabled: boolean }) => {
  const conjunction = useFormValue(form, "conjunction");

  if (index > 1) {
    return <ConjunctionLabel>{formatConjunctionLabel(conjunction)}</ConjunctionLabel>;
  }

  return (
    <FormControl form={form} name="conjunction">
      {({ value, onChange }) => (
        <FilterDropdown
          items={[
            { value: "and", label: "And" },
            { value: "or", label: "Or" },
          ]}
          disabled={disabled}
          value={value}
          onChange={onChange}
        />
      )}
    </FormControl>
  );
};

/**
 * Column picker for a single filter row (pinned sidebar and unpinned popup).
 * Uses core Select with groupBy, optionRenderer, and badge shown in the closed trigger.
 * Receives `pickerFilters` — the plain flat currentView.availableFilters list — so that
 * filtersToPickerGroups always gets {id, field, ...} objects.
 */
const FilterColumnPicker = observer(
  ({
    form,
    path,
    commit,
    filter,
    pickerFilters,
    recentEntries,
    onSaveOnSwitch,
    onSaveInPlace,
    disabled,
    onOpen,
    onClose,
  }: any) => {
    const handleChange = (id: string) => {
      // The column reshapes the row (condition, value, child filters): the store changes it, the form follows.
      commit();
      const departingId = filter.filter.id;
      const departingOperator = filter.operator;
      const departingValue = filter.value;
      // Only persist the departing filter if it's fully valid — prevents leaking
      // default/auto-assigned fields that the user never intentionally configured.
      const departingIsValid = filter.isValidFilter;

      if (id?.startsWith(RECENT_COLUMN_PREFIX)) {
        const realId = id.slice(RECENT_COLUMN_PREFIX.length);
        const entry = recentEntries?.find((e: any) => e.id === realId);
        if (departingIsValid) onSaveInPlace?.(departingId, departingOperator, departingValue);
        filter.setFilterFromRecent(realId, entry?.operator ?? null, entry?.value ?? null);
      } else {
        if (departingIsValid) onSaveOnSwitch?.(departingId, departingOperator, departingValue);
        filter.setFilterDelayed(id);
      }
    };

    return (
      <FormControl form={form} name={`${path}.column`}>
        {({ value }: { value: string | null }) => (
          <ColumnPicker
            availableFilters={pickerFilters}
            recentEntries={recentEntries}
            value={value ?? null}
            onChange={handleChange}
            placeholder={filter.field?.title || "Column"}
            size="small"
            disabled={disabled || isFilterEditingDisabled(filter.field)}
            onOpen={onOpen}
            onClose={onClose}
            renderSelected={(selectedOptions: any[], placeholder: string) => {
              const opt = selectedOptions?.[0];
              if (!opt)
                return (
                  <Typography as="span" variant="body" size="smallest" className="truncate block min-w-0">
                    {placeholder}
                  </Typography>
                );
              // Closed trigger shows Group > Field (same as Recent items); label truncates when narrow.
              return (
                <ColumnPickerOptionContent
                  option={{
                    ...opt,
                    groupTitle: opt.groupTitle ?? opt.group ?? undefined,
                  }}
                  truncate
                />
              );
            }}
          />
        )}
      </FormControl>
    );
  },
);

type FilterLineProps = {
  form: FiltersForm;
  /** Writes the form's pending values before a change on the store reshapes a row. */
  commit: () => void;
  filter: any;
  pickerFilters: any[];
  recentEntries?: any[];
  /** The row's index in the form's filters. */
  index: number;
  view: any;
  onSaveOnSwitch?: (id: string, operator: string, value: unknown) => void;
  onSaveInPlace?: (id: string, operator: string, value: unknown) => void;
  disabled?: boolean;
  disabledTooltip?: string;
};

/**
 * A single filter row: column selector + operator + value input + delete button.
 *
 * Recents are saved at two moments:
 *  1. On column switch (onChange) — the departing column is saved immediately.
 *  2. On any state change — a debounced (500ms) auto-save persists the current
 *     column's state in-place, so recents stay fresh even without switching away.
 *
 * Column switch behavior depends on whether the target is a "Recent" item:
 *  - Recent item -> restore full state (column, operator, value) from the stored entry
 *    via setFilterFromRecent; save departing column in-place (no reorder).
 *  - Non-recent item -> save departing column to front of recents (reorder);
 *    apply new column with smart operator/value carry-over via setFilterDelayed.
 *
 * Both pinned (sidebar) and unpinned (popup) layouts use ColumnPicker so the
 * filter field list and section headers stay identical (FIT-2433).
 */
export const FilterLine = observer(
  ({
    form,
    commit,
    filter,
    pickerFilters,
    recentEntries,
    index,
    view,
    onSaveOnSwitch,
    onSaveInPlace,
    disabled = false,
    disabledTooltip,
  }: FilterLineProps) => {
    const path = `filters.${index}` as const;
    const childFilters: any[] = filter.child_filters;
    // The child rows the form holds; each is drawn with its filter in the store, found by key.
    const { rows: childRows } = useFormRows(form, `${path}.children`);
    const configuredChildAliases =
      filter.field.allowed_child_filters?.length > 0
        ? filter.field.allowed_child_filters
        : filter.field.child_filter
          ? [filter.field.child_filter]
          : [];
    const canConfigureChildren = filter.field.allowed_child_filters?.length > 0;
    const allFilterTypes = view.parent?.availableFilters ?? view.availableFilters;
    const childFilterTypes = configuredChildAliases
      .map((alias: string) => findChildFilterType(allFilterTypes, filter.field, alias, filter.target))
      .filter(Boolean);
    const childColumnItems = childFilterTypes.map((filterType: any) => ({
      value: filterType.id,
      label: filterType.field.title,
      disabled:
        filterType.field.disabled ||
        !filterType.field.available_for_new_filters ||
        filterType.field.filter_available === false,
    }));
    const defaultChildFilterType = childFilterTypes.find(
      (filterType: any) =>
        !filterType.field.disabled &&
        filterType.field.available_for_new_filters &&
        filterType.field.filter_available !== false,
    );
    // Editing controls are disabled when the tab is locked (UTC-949) or the filter is
    // unavailable (FIT-2173); removal stays governed by lock only so unavailable filters
    // remain removable.
    const isDisabled = disabled || isFilterEditingDisabled(filter.field);
    const lockTooltip = disabled ? disabledTooltip : undefined;
    const unavailableReason = filter.field.filter_available === false ? filter.field.unavailable_reason : null;

    // Debounced auto-save: persist current filter state to recents after it settles.
    const saveTimerRef = React.useRef<ReturnType<typeof setTimeout>>();
    const filterId = filter.filter?.id;
    const filterOperator = filter.operator;
    const filterValue = filter.value;
    const isValid = filter.isValidFilter;

    React.useEffect(() => {
      if (!filterId || !filterOperator || !isValid) return;

      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        onSaveOnSwitch?.(filterId, filterOperator, filterValue);
      }, RECENTS_AUTOSAVE_DELAY_MS);

      return () => clearTimeout(saveTimerRef.current);
    }, [filterId, filterOperator, filterValue, isValid, onSaveOnSwitch]);

    const showNest = childFilters.length > 0 || canConfigureChildren;
    const childScopeHint = childFilterScopeHint(filter.field);
    // Hide the help tooltip while the picker is open so it does not cover the column list.
    const [isPickerOpen, setPickerOpen] = React.useState(false);

    return (
      <div
        className={cn("filterLine")
          .mod({ hasChild: childFilters.length > 0 })
          .toClassName()}
        data-testid="filter-line"
      >
        <div className={cn("filterLine").elem("column").mix("conjunction").toClassName()}>
          {index === 0 ? (
            <ConjunctionLabel>Where</ConjunctionLabel>
          ) : (
            <Conjunction index={index} form={form} disabled={disabled} />
          )}
        </div>

        <Tooltip title={filter.field.help} disabled={!filter.field.help || isPickerOpen}>
          <div className={cn("filterLine").elem("column").mix("field").toClassName()} data-testid="filter-line-column">
            <FilterColumnPicker
              form={form}
              path={path}
              commit={commit}
              filter={filter}
              pickerFilters={pickerFilters}
              recentEntries={recentEntries}
              onSaveOnSwitch={onSaveOnSwitch}
              onSaveInPlace={onSaveInPlace}
              disabled={disabled}
              onOpen={() => setPickerOpen(true)}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        </Tooltip>

        <FilterOperation
          form={form}
          path={path}
          commit={commit}
          filter={filter}
          field={filter.field}
          disabled={isDisabled}
        />

        <div className={cn("filterLine").elem("remove").toClassName()}>
          <Button
            type="button"
            look="ghost"
            variant="negative"
            size="smaller"
            disabled={disabled}
            tooltip={lockTooltip}
            onClick={(event) => {
              event.stopPropagation();
              filter.delete();
            }}
            aria-label="Remove filter"
            data-testid="filter-line-remove"
            icon={<XIcon size={FILTER_CHROME_ICON_SIZE} aria-hidden="true" />}
          />
        </div>

        {unavailableReason && <UnavailableFilterNotice reason={unavailableReason} />}

        {/* Nest under the field column so children read as refinements of the parent, not peers */}
        {showNest && (
          <div className={cn("filterLine").elem("nest").toClassName()} data-testid="filter-line-nest">
            {childRows.map((row) => {
              const childPath = `${path}.children.${row.index}` as const;
              const childKey = form.getValues(`${childPath}.key`);
              const childFilter = childFilters.find((child) => child.id === childKey);
              // A child the store removed stays in the form until it follows; it is not drawn.
              if (!childFilter) return null;
              const childAliasIsAllowed = configuredChildAliases.includes(childFilter.field.alias);
              const isReviewIndicatorChild = REVIEW_INDICATOR_CHILD_ALIASES.has(childFilter.field.alias);
              const childIsDisabled =
                isDisabled ||
                !canConfigureChildren ||
                !childAliasIsAllowed ||
                isFilterEditingDisabled(childFilter.field);
              const childUnavailableReason =
                childFilter.field.filter_available === false ? childFilter.field.unavailable_reason : null;

              return (
                <React.Fragment key={childFilter.id}>
                  <Tooltip title={childScopeHint} disabled={!childScopeHint}>
                    <div
                      className={cn("filterLine").elem("column").mix("conjunction").toClassName()}
                      data-testid="filter-line-child-conjunction"
                    >
                      <ConjunctionLabel>And</ConjunctionLabel>
                    </div>
                  </Tooltip>

                  <Tooltip title={childFilter.field.help}>
                    <div className={cn("filterLine").elem("column").mix("field").toClassName()}>
                      <FormControl form={form} name={`${childPath}.column`}>
                        {({ value }) => (
                          <FilterDropdown
                            placeholder={childFilter.field.title}
                            value={value}
                            items={childColumnItems}
                            disabled={childIsDisabled}
                            // The column reshapes the child row: the store changes it, the form follows.
                            onChange={(filterTypeId: string) => {
                              commit();
                              childFilter.setFilterDelayed(filterTypeId);
                            }}
                          />
                        )}
                      </FormControl>
                    </div>
                  </Tooltip>

                  <FilterOperation
                    form={form}
                    path={childPath}
                    commit={commit}
                    filter={childFilter}
                    field={childFilter.field}
                    disabled={childIsDisabled}
                    inputType={isReviewIndicatorChild ? "Boolean" : undefined}
                  />

                  <div className={cn("filterLine").elem("remove").toClassName()}>
                    <Button
                      type="button"
                      look="ghost"
                      variant="negative"
                      size="smaller"
                      disabled={disabled}
                      tooltip={lockTooltip}
                      onClick={(event) => {
                        event.stopPropagation();
                        view.removeChildFilter(filter, childFilter);
                      }}
                      aria-label="Remove child filter"
                      data-testid="filter-line-remove-child"
                      icon={<XIcon size={FILTER_CHROME_ICON_SIZE} aria-hidden="true" />}
                    />
                  </div>

                  {childUnavailableReason && <UnavailableFilterNotice reason={childUnavailableReason} />}
                </React.Fragment>
              );
            })}

            {canConfigureChildren && (
              <div className={cn("filterLine").elem("child-actions").toClassName()}>
                <Button
                  type="button"
                  look="ghost"
                  size="smaller"
                  disabled={isDisabled || !defaultChildFilterType}
                  tooltip={disabled ? lockTooltip : unavailableReason}
                  onClick={() => view.addChildFilter(filter, defaultChildFilterType)}
                  data-testid="filter-line-add-child"
                  className="text-neutral-content-subtle [&_em]:size-500"
                  leading={<PlusIcon size={FILTER_CHROME_ICON_SIZE} className="shrink-0" aria-hidden="true" />}
                >
                  Add Child Filter
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  },
);
