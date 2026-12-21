import { observer } from "mobx-react";
import { getRoot } from "mobx-state-tree";
import { useMemo } from "react";
import { FormControl, useFormValue } from "@humansignal/app-common/forms";
import { cn } from "../../../utils/bem";
import { FilterDropdown } from "../FilterDropdown";
import * as FilterInputs from "../types";
import { allowedFilterOperations } from "../types/Utility";
import { Common } from "../types/Common";
import { FF_BROS_1203, isFF } from "../../../utils/feature-flags";
import { LIST_MEMBERSHIP_OPS, supportsListMembership } from "./list-membership";
import { changeOperator, type FiltersForm, plain } from "../filters-form";

type FilterWidget = { key: string; label: string; input?: (props: any) => JSX.Element | null };

type FilterOperationProps = {
  form: FiltersForm;
  /** The row in the form: `filters.<i>` or `filters.<i>.children.<j>`. */
  path: `filters.${number}` | `filters.${number}.children.${number}`;
  /** Writes the form's pending values before a change of condition reshapes the row. */
  commit: () => void;
  filter: any;
  field: any;
  disabled?: boolean;
  inputType?: string;
};

/** The condition and the value of one filter row. */
export const FilterOperation = observer(
  ({ form, path, commit, filter, field, disabled, inputType }: FilterOperationProps) => {
    const cellView = filter.cellView;
    // Child review indicators reuse Number columns for top-level counts; override the
    // value widgets to Boolean yes/no without changing the shared column type.
    const resolvedType = inputType ?? filter.filter.currentType;
    const inputs = FilterInputs as unknown as Record<string, FilterWidget[]>;
    const types: FilterWidget[] = cellView?.customOperators ?? [...(inputs[resolvedType] ?? inputs.String), ...Common];
    const operator = filter.operator;

    const selected = useMemo(() => {
      if (operator) {
        // Saved operators that are not in this widget set must stay as-is
        // (FIT-2480: do not rewrite `reviews_accepted > 1` into `is yes`).
        return types.find((t) => t.key === operator);
      }

      const result = types[0];
      // New filters with no operator yet default to the first widget.
      // Skip when read-only/locked: mount-time setOperator→save must not run (FIT-2396).
      if (!disabled && result?.key != null && filter.operator !== result.key) {
        filter.setOperator(result.key);
      }
      return result;
    }, [operator, types, filter, disabled]);

    // The store changes the condition first and reshapes the value (a single value becomes a list); until the
    // form follows, the value control reads the store's value so it never gets one of the wrong shape.
    const formOperator = useFormValue(form, `${path}.operator` as never) as unknown as string | undefined;
    const formFollows = formOperator === filter.operator;

    const availableOperators = filter.cellView?.filterOperators;
    const Input = selected?.input;
    const multiple = filter.schema?.multiple ?? false;
    // Match Columns picker (FIT-2396): single-select → disabled; multi-select → readOnly.
    const valueDisabled = Boolean(disabled && !multiple);
    const valueReadOnly = Boolean(disabled && multiple);
    let operatorList: FilterWidget[] = allowedFilterOperations(types, (getRoot(filter) as any)?.SDK?.type);
    // BROS-1203 — hide list-membership operators unless FF is on AND the column is allowlisted.
    if (!isFF(FF_BROS_1203) || !supportsListMembership(filter)) {
      operatorList = operatorList.filter((op) => !LIST_MEMBERSHIP_OPS.has(op.key));
    }
    if (filter.filter.field.isAnnotationResultsFilterColumn) {
      // We want at most one of "equal" or "contains" per filter type
      // They resolve to the same backend query in this custom case
      const hasEqualOperators = operatorList.some((o) => ["equal", "not_equal"].includes(o.key));
      const allowedOperators = hasEqualOperators ? ["equal", "not_equal"] : ["contains", "not_contains"];
      operatorList = operatorList.filter((op) => allowedOperators.includes(op.key));
    }
    const operators = operatorList.map(({ key, label }) => {
      if (filter.filter.field.isAnnotationResultsFilterColumn) {
        if (multiple) {
          if (key === "contains") label = "includes all";
          if (key === "not_contains") label = "does not include all";
        } else {
          if (key === "contains") label = "is";
          if (key === "not_contains") label = "is not";
        }
      } else if (multiple && filter.cellView?.customOperators) {
        if (key === "contains") label = "is any of";
        if (key === "not_contains") label = "is none of";
      }
      return { value: key, label };
    });
    const columnClass = cn("filterLine").elem("column");

    if (!types.length) return null;

    return (
      <>
        <div className={columnClass.mix("operation").toClassName()} data-testid="filter-line-operator">
          <FormControl form={form} name={`${path}.operator`}>
            {({ value }) => (
              <FilterDropdown
                placeholder="Condition"
                value={value}
                disabled={types.length === 1 || disabled}
                items={availableOperators ? operators.filter((op) => availableOperators.includes(op.value)) : operators}
                // The condition reshapes the row (value type, default value): the store changes it, the form follows.
                onChange={(next: string) => {
                  if (disabled) return;
                  changeOperator(filter, next, commit);
                }}
              />
            )}
          </FormControl>
        </div>
        {Input ? (
          <div className={columnClass.mix("value").toClassName()} data-testid="filter-line-value">
            <FormControl form={form} name={`${path}.value`}>
              {({ value, onChange }) => (
                <Input
                  {...field}
                  key={`${filter.filter.id}-${resolvedType}`}
                  schema={filter.schema}
                  filter={filter}
                  multiple={multiple}
                  value={formFollows ? value : plain(filter.currentValue)}
                  // Locked / unavailable filters must not change (FIT-2447).
                  onChange={(next: unknown) => {
                    if (!disabled) onChange(next);
                  }}
                  size="small"
                  disabled={valueDisabled}
                  readOnly={valueReadOnly}
                />
              )}
            </FormControl>
          </div>
        ) : null}
      </>
    );
  },
);
