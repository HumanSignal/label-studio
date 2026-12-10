import { useCallback, useEffect, useMemo, useRef } from "react";
import { getSnapshot, isAlive, isStateTreeNode } from "mobx-state-tree";
import { z } from "zod";
import { type AppForm, useAppForm } from "@humansignal/app-common/forms";
import { emitDatamanagerTabEvent } from "../../utils/datamanagerTelemetry";

const childRow = z.object({
  key: z.string(),
  column: z.string().nullable(),
  operator: z.string().nullable(),
  value: z.any(),
});

const filterRow = childRow.extend({ children: z.array(childRow) });

export const filtersSchema = z.object({
  conjunction: z.enum(["and", "or"]),
  filters: z.array(filterRow),
});

export type FiltersValues = z.infer<typeof filtersSchema>;
export type FilterRowValues = z.infer<typeof childRow>;
export type FiltersForm = AppForm<FiltersValues>;

/** A filter of the view's store (tab_filter.js); typed loosely, the store is MobX-State-Tree JavaScript. */
export type StoreFilter = {
  id: string;
  filter: { id: string | null };
  operator: string | null;
  currentValue: unknown;
  child_filters: StoreFilter[];
  view: unknown;
  setOperator: (operator: string) => void;
  setValue: (value: unknown) => void;
  save: (force?: boolean) => void;
};

export type StoreView = {
  conjunction: "and" | "or";
  currentFilters: StoreFilter[];
  setConjunction: (value: "and" | "or") => void;
};

/** A store value as plain data: a range is an MST node, the form holds what it would serialise to. */
export const plain = (value: unknown) => {
  if (isStateTreeNode(value)) return getSnapshot(value);
  return value === undefined ? null : value;
};

const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

const rowOf = (filter: StoreFilter): FilterRowValues => ({
  key: filter.id,
  column: filter.filter?.id ?? null,
  operator: filter.operator ?? null,
  value: plain(filter.currentValue),
});

/** The view's filters as the form's values: the record the form follows. */
export const filtersValuesOf = (view: StoreView): FiltersValues => ({
  conjunction: view.conjunction,
  filters: view.currentFilters.map((filter) => ({
    ...rowOf(filter),
    children: (filter.child_filters ?? []).map(rowOf),
  })),
});

/**
 * Writes one row's value to its filter. The column and the condition are changed on the store directly (they
 * reshape the row: operators, default value, child filters), so a row the store has moved on from is skipped.
 */
const applyRow = (filter: StoreFilter | undefined, row: FilterRowValues) => {
  if (!filter || filter.filter?.id !== row.column || filter.operator !== row.operator) return;
  if (sameValue(row.value, plain(filter.currentValue))) return;
  filter.setValue(row.value);
  filter.save(true);
};

/** Writes the form's values back to the view with the store calls the filter controls always made. */
export const applyFiltersValues = (view: StoreView, values: FiltersValues) => {
  if (values.conjunction !== view.conjunction) view.setConjunction(values.conjunction);
  for (const row of values.filters) {
    const filter = view.currentFilters.find((item) => item.id === row.key);
    applyRow(filter, row);
    for (const childRow of row.children) {
      applyRow(
        filter?.child_filters.find((child) => child.id === childRow.key),
        childRow,
      );
    }
  }
};

/** The filters panel's form: follows the view, and saves the values the user changes to it as they change. */
export const useFiltersForm = (view: StoreView) => {
  const values = filtersValuesOf(view);
  const form = useAppForm({
    schema: filtersSchema,
    values,
    autosave: true,
    onSubmit: (data: FiltersValues) => applyFiltersValues(view, data),
  });

  /** Writes what the form holds now, before a change made on the store reshapes a row. */
  const commit = useCallback(() => {
    // A view deleted with its tab has nothing left to write to.
    if (isStateTreeNode(view) && !isAlive(view)) return;
    applyFiltersValues(view, form.getValues());
  }, [view, form]);

  // Closing the panel or switching tabs while a change waits for its save writes it instead of dropping it.
  const latestCommit = useRef(commit);
  latestCommit.current = commit;
  useEffect(() => () => latestCommit.current(), []);

  return useMemo(() => ({ form, commit }), [form, commit]);
};

/** The store calls for a change of condition, after the form's pending values. */
export const changeOperator = (filter: StoreFilter, operator: string, commit: () => void) => {
  commit();
  filter.setOperator(operator);
  emitDatamanagerTabEvent(filter.view, "dm_filter_operator_changed", {
    column: filter.filter?.id ?? null,
    operator,
  });
};
