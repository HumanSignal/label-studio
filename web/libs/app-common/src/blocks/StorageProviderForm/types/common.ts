import type { FC } from "react";
import type { z } from "zod";

// Field types that can be rendered
export type FieldType = "text" | "password" | "number" | "select" | "toggle" | "counter" | "textarea" | "hidden";

export interface VisibleWhen {
  field: string; // Name of the field that depends on for visibility
  value: string | string[] | ((dependencyValue: any, formData: Record<string, any>) => boolean); // Value(s) or function to check if field should be visible
}

// Field definition interface
export interface FieldDefinition {
  name: string;
  type: FieldType;
  label: string;
  description?: string;
  placeholder?: string;
  required?: boolean;
  schema: z.ZodType;
  hidden?: boolean;
  defaultValue?: unknown;
  options?: Array<{ value: string | boolean | number; label: string }>; // For select fields
  min?: number; // For number/counter fields
  max?: number; // For number/counter fields
  step?: number; // For number/counter fields
  autoComplete?: string; // For input fields
  accessKey?: boolean; // Whether this field is an access key/credential that should be handled specially in edit mode
  target?: "import" | "export"; // Only show this field for the specified storage type (undefined = show for both)
  resetConnection?: boolean; // Whether changing this field should reset the connection check (default: true)
  readOnly?: boolean; // Whether this field should be read-only (not editable by user)
  visibleWhen?: VisibleWhen;
  /** The field is enabled only while this condition matches current form data. */
  dependsOn?: {
    field: string;
    value: unknown | ((dependencyValue: any, formData: Record<string, any>) => boolean);
  };
  /** When set, the field is required only if this condition matches current form data. */
  requiredWhen?: VisibleWhen;
}

export interface MessageDefinition {
  name: string;
  type: "message";
  content: JSX.Element | FC;
  variant?: "warning";
  visibleWhen?: VisibleWhen;
}

// Layout row definition
export interface LayoutRow {
  fields: string[]; // Field names that share the row
  /**
   * How many of the row's 12 columns each field takes, in the order of `fields`: `[8, 4]` gives a long field
   * and a short one. Without it the fields share the row equally. Below the `md` breakpoint every field takes
   * the full width, one under another.
   */
  spans?: number[];
  /** Consecutive rows with the same group sit under that title: "Location", "Credentials". */
  group?: string;
}

// Provider configuration interface
export interface ProviderConfig {
  name: string;
  title: string;
  description: string;
  fields: (FieldDefinition | MessageDefinition)[];
  layout: LayoutRow[];
  icon?: FC<any>;
  disabled?: boolean;
  badge?: JSX.Element;
}
