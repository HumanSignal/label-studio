import type { FC } from "react";
import { cn } from "@humansignal/ui";
import { FormSection, formControlCell, useFormValues } from "../../../forms";
import type { FieldDefinition, LayoutRow, MessageDefinition, ProviderConfig } from "../types/common";
import { getFieldsForRow, isFieldVisible } from "../types/provider";
import type { StorageForm, StorageTarget, StorageValues } from "../values";
import { FieldRenderer } from "./field-renderer";

interface ProviderFormProps {
  form: StorageForm;
  provider: ProviderConfig;
  isEditMode?: boolean;
  target?: StorageTarget;
}

type RowField = FieldDefinition | MessageDefinition;
type VisibleRow = { key: string; fields: RowField[]; spans: number[]; group?: string };

const COLUMNS = 12;

// Tailwind only ships the classes it can read whole, so each span is written out.
const SPAN = [
  "",
  "md:col-span-1",
  "md:col-span-2",
  "md:col-span-3",
  "md:col-span-4",
  "md:col-span-5",
  "md:col-span-6",
  "md:col-span-7",
  "md:col-span-8",
  "md:col-span-9",
  "md:col-span-10",
  "md:col-span-11",
  "md:col-span-12",
];

const hasControl = (field: RowField) => field.type !== "hidden";

/**
 * The fields of a row that are on screen, with the columns each one takes. The row's `spans` hold while all
 * its fields show; once one is hidden (another target, a `visibleWhen` rule) the rest share the row equally,
 * so a field never sits beside an empty space.
 */
function visibleRow(row: LayoutRow, provider: ProviderConfig, values: StorageValues, target?: StorageTarget) {
  const all = getFieldsForRow(provider.fields, row.fields).filter(hasControl);
  const fields = getFieldsForRow(provider.fields, row.fields, target).filter(
    (field) => hasControl(field) && isFieldVisible(field, values),
  );
  if (fields.length === 0) return null;

  const complete = fields.length === all.length && row.spans?.length === row.fields.length;
  const equal = Math.max(1, Math.floor(COLUMNS / fields.length));
  const spans = fields.map((field) => (complete ? (row.spans?.[row.fields.indexOf(field.name)] ?? equal) : equal));
  return { key: row.fields.join("+"), fields, spans, group: row.group } satisfies VisibleRow;
}

const ProviderMessage = ({ field }: { field: MessageDefinition }) => {
  const Content = typeof field.content === "function" ? (field.content as FC) : null;
  return Content ? <Content /> : (field.content as JSX.Element);
};

/**
 * The provider's fields, row by row as its layout lists them, on a 12-column grid from the `md` breakpoint up
 * and in one column below it. Rows that share a group sit under its title.
 */
export const ProviderForm = ({ form, provider, isEditMode = false, target }: ProviderFormProps) => {
  const values = useFormValues(form);

  const rows = provider.layout
    .map((row) => visibleRow(row, provider, values, target))
    .filter((row): row is VisibleRow => row !== null);

  // Consecutive rows of one group become one section; rows with no group stand on their own.
  const blocks: { group?: string; rows: VisibleRow[] }[] = [];
  for (const row of rows) {
    const last = blocks[blocks.length - 1];
    if (row.group && last?.group === row.group) last.rows.push(row);
    else blocks.push({ group: row.group, rows: [row] });
  }

  const renderRow = (row: VisibleRow, grouped: boolean) => (
    <div
      key={row.key}
      // Stacked on a narrow screen, the fields of a row keep the gap the rows around them have.
      className={cn("grid grid-cols-1 gap-x-wide md:grid-cols-12", grouped ? "gap-y-base" : "gap-y-wide")}
    >
      {row.fields.map((field, index) => (
        <div
          key={field.name}
          className={cn(
            "min-w-0",
            SPAN[Math.min(row.spans[index], COLUMNS)],
            // A toggle has no label above it: beside a labelled field it lines up with that field's control.
            field.type === "toggle" && row.fields.length > 1 && formControlCell,
          )}
        >
          {field.type === "message" ? (
            <ProviderMessage field={field} />
          ) : (
            <FieldRenderer form={form} field={field} values={values} isEditMode={isEditMode} />
          )}
        </div>
      ))}
    </div>
  );

  return (
    <>
      {blocks.map((block) =>
        block.group ? (
          <FormSection key={`${block.group}:${block.rows[0].key}`} nested title={block.group}>
            {block.rows.map((row) => renderRow(row, true))}
          </FormSection>
        ) : (
          block.rows.map((row) => renderRow(row, false))
        ),
      )}
    </>
  );
};
