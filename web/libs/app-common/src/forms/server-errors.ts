import { getValidationErrors } from "@humansignal/core";

/** Keys the API uses for an error that belongs to the whole request, not to one field. */
const GENERAL_KEYS = new Set(["non_field_errors", "detail", "__all__"]);

type Failure = { error?: unknown; response?: unknown; $meta?: { ok?: boolean; status?: number }; status?: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One message as text: DRF sends a string or an ErrorDetail-like `{ string }`. */
const asText = (item: unknown) => (isRecord(item) && "string" in item ? String(item.string) : String(item));

const isMessage = (item: unknown) => !isRecord(item) || "string" in item;

/** `validation_errors` as `{ "path.to.field": [messages] }`, with nested objects and rows flattened to dot paths. */
function flatten(errors: Record<string, unknown>, prefix = "", into: Record<string, string[]> = {}) {
  for (const [key, raw] of Object.entries(errors)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (raw == null) continue;
    if (Array.isArray(raw)) {
      const messages = raw.filter(isMessage).map(asText);
      if (messages.length > 0) into[path] = messages;
      raw.forEach((item, index) => {
        if (!isMessage(item)) flatten(item as Record<string, unknown>, `${path}.${index}`, into);
      });
    } else if (isMessage(raw)) {
      into[path] = [asText(raw)];
    } else {
      flatten(raw as Record<string, unknown>, path, into);
    }
  }
  return into;
}

export type ServerErrors = {
  /** Errors for fields that are on screen, by field name. */
  fields: Record<string, string>;
  /** Everything else, as one message for the form. Null when every error found its field. */
  message: string | null;
};

/**
 * Splits a failed API result into errors for the fields on screen and a message for the form.
 * An error whose field is not rendered goes to the message, so it is never hidden.
 */
export function readServerErrors(result: unknown, isOnScreen: (name: string) => boolean): ServerErrors {
  const failure = (result ?? {}) as Failure;
  const flat = flatten(getValidationErrors(result) ?? {});
  const fields: Record<string, string> = {};
  const rest: string[] = [];

  for (const [path, messages] of Object.entries(flat)) {
    const text = messages.join(" ");
    if (isOnScreen(path)) fields[path] = text;
    else rest.push(GENERAL_KEYS.has(path) ? text : `${path}: ${text}`);
  }

  if (rest.length > 0) return { fields, message: rest.join(" ") };
  if (Object.keys(fields).length > 0) return { fields, message: null };

  const response = isRecord(failure.response) ? failure.response : {};
  const detail = response.detail ?? failure.error;
  return { fields, message: typeof detail === "string" && detail ? detail : "Could not save. Try again." };
}

/** The reason a save failed, as one sentence for a toast: the server's messages without field names, or null. */
export function failureText(result: unknown): string | null {
  if (result instanceof Error) return result.message || null;
  const messages = Object.values(flatten(getValidationErrors(result) ?? {})).flat();
  if (messages.length > 0) return messages.join(" ");
  const failure = (result ?? {}) as Failure;
  const response = isRecord(failure.response) ? failure.response : {};
  const detail = response.detail ?? failure.error;
  return typeof detail === "string" && detail ? detail : null;
}

/**
 * A result the form must not report as saved. The API provider hands back a bare `Response` when the request
 * itself failed (offline); a result from the provider carries `$meta`, and only `ok: true` is a save.
 */
export const isFailure = (result: unknown): boolean => {
  if (typeof Response !== "undefined" && result instanceof Response) return true;
  if (!isRecord(result)) return false;
  const failure = result as Failure;
  if (failure.$meta) return failure.$meta.ok !== true;
  return Boolean(failure.error);
};

/** True for a request error (4xx), which the form shows itself. Server faults (5xx) keep the global dialog. */
export const isRequestError = (response: unknown): boolean => {
  const failure = (response ?? {}) as Failure;
  return (failure.$meta?.status ?? failure.status ?? 500) < 500;
};
