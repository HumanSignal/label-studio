import type { AppForm } from "../../forms";
import type { FieldDefinition, MessageDefinition, ProviderConfig } from "./types/common";
import { coalesceSelectFieldValue, extractDefaultValues, omitHiddenProviderFields } from "./types/provider";

/** The wizard's values: the keys every storage has, plus the ones its provider describes. */
export type StorageValues = Record<string, any>;
export type StorageForm = AppForm<StorageValues, StorageValues>;
export type StorageTarget = "import" | "export";
export type StorageFile = { key: string | null; size?: number; last_modified?: string };

/** Keys a storage has whatever its provider. */
const COMMON_KEYS = [
  "project",
  "provider",
  "title",
  "prefix",
  "path",
  "use_blob_urls",
  "regex_filter",
  "recursive_scan",
  "can_delete_objects",
];

const isField = (field: FieldDefinition | MessageDefinition): field is FieldDefinition => field.type !== "message";

/** The provider's fields that hold a value. */
export const valueFields = (config: ProviderConfig | undefined): FieldDefinition[] =>
  (config?.fields ?? []).filter(isField);

const keysOf = (config: ProviderConfig) => new Set([...COMMON_KEYS, ...config.fields.map((field) => field.name)]);

const pick = (data: StorageValues, keys: Set<string>) =>
  Object.fromEntries(Object.entries(data).filter(([key]) => keys.has(key)));

const isEmpty = (value: unknown) => value === undefined || value === null || value === "";

/**
 * The values of a new storage of this provider. Switching provider keeps what the two providers share
 * (the title, the import settings) and takes the new provider's defaults for the rest.
 */
export function createValues(
  config: ProviderConfig,
  project: unknown,
  defaults: StorageValues = {},
  previous: StorageValues = {},
): StorageValues {
  return {
    project,
    title: previous.title || "",
    use_blob_urls: previous.use_blob_urls || false,
    recursive_scan: previous.recursive_scan ?? false,
    regex_filter: previous.regex_filter || "",
    ...pick(previous, keysOf(config)),
    ...extractDefaultValues(config.fields),
    ...defaults,
    provider: config.name,
  };
}

/**
 * The values of a stored storage. A secret is never sent back by the API, so it starts empty and is left out of
 * the request unless a new one is typed.
 */
export function editValues(
  storage: StorageValues,
  config: ProviderConfig | undefined,
  project: unknown,
): StorageValues {
  const provider = storage.type || storage.provider || "s3";
  const base = { use_blob_urls: false, recursive_scan: false, regex_filter: "", title: "", project };
  if (!config) return { ...base, ...pick(storage, new Set(COMMON_KEYS)), provider };

  const values: StorageValues = { ...base, ...pick(storage, keysOf(config)) };
  for (const field of valueFields(config)) {
    const stored = values[field.name];
    if (field.accessKey) {
      values[field.name] = "";
      continue;
    }
    switch (field.type) {
      case "counter":
        // A counter the API holds as null or 0 shows the provider's default.
        if (isEmpty(stored) || stored === 0) values[field.name] = extractDefaultValues([field])[field.name];
        break;
      case "text":
      case "password":
      case "textarea":
        if (!field.required && (stored === null || stored === undefined)) values[field.name] = "";
        break;
      case "number":
        if (!field.required && stored === 0 && field.min && field.min > 0) values[field.name] = field.min;
        break;
      case "toggle":
        if (!field.required && (stored === null || stored === undefined)) values[field.name] = false;
        break;
      case "select":
        values[field.name] = coalesceSelectFieldValue(field, stored);
        break;
    }
  }
  return { ...values, provider };
}

/** A stored storage keeps a secret that is left empty: it is not part of what is validated or sent. */
export function withoutEmptySecrets(values: StorageValues, config: ProviderConfig | undefined): StorageValues {
  const cleaned = { ...values };
  for (const field of valueFields(config)) {
    if (field.accessKey && isEmpty(cleaned[field.name])) delete cleaned[field.name];
  }
  return cleaned;
}

/** The request body: without the fields the provider hides, and for a stored storage without untouched secrets. */
export function requestBody(
  values: StorageValues,
  config: ProviderConfig | undefined,
  storage?: StorageValues,
): StorageValues {
  const visible = omitHiddenProviderFields({ ...values }, config?.fields);
  if (!storage) return visible;
  const body = withoutEmptySecrets(config ? pick(visible, keysOf(config)) : visible, config);
  if (storage.id !== undefined && storage.id !== null) body.id = storage.id;
  return body;
}

/** True while the field's `dependsOn` rule does not hold: the field is shown disabled. */
export function isDisabledByDependency(field: FieldDefinition, values: StorageValues): boolean {
  if (!field.dependsOn) return false;
  const current = values[field.dependsOn.field];
  const expected = field.dependsOn.value;
  return typeof expected === "function" ? !expected(current, values) : current !== expected;
}

/** True when changing this value makes a tested connection and a loaded preview out of date. */
export function resetsConnection(name: string, config: ProviderConfig | undefined): boolean {
  const field = valueFields(config).find((candidate) => candidate.name === name);
  return field?.resetConnection !== false;
}
