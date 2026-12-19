import { z } from "zod";
import { isServerFieldVisible, type ServerFieldGroup, serverFieldList } from "./server-fields";

/** Text that must be filled in. Surrounding spaces are dropped. */
export const requiredText = (message = "This field is required") => z.string().trim().min(1, message);

/** A full URL with its scheme. */
export const url = (message = "Enter a valid URL") => z.string().trim().pipe(z.url(message));

const ORIGIN = /^(\*\.)?[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;

/** `https://app.example.com/path` as the API stores an origin: `app.example.com`. */
export const normalizeOrigin = (raw: string) => {
  const value = raw.trim();
  const host = value.includes("://") ? value.split("://")[1] : value;
  return host.split("/")[0].replace(/\.$/, "");
};

/**
 * A host a page may be loaded from: `app.example.com`, or `*.example.com` for every subdomain.
 * A pasted URL is reduced to its host. Empty is allowed, so a form can drop empty rows.
 */
export const origin = () =>
  z
    .string()
    .transform(normalizeOrigin)
    .refine((value) => value === "" || ORIGIN.test(value), {
      error: (issue) => `Invalid domain "${issue.input}". Use app.example.com or *.example.com`,
    });

/**
 * A secret the API never sends back (a password, a token). The field starts empty and is left out of
 * the request unless the user typed a new value, so saving the form keeps the stored secret.
 */
export const secret = () =>
  z
    .string()
    .optional()
    .transform((value) => value || undefined);

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

/**
 * The schema of a form the API describes: a described field marked `required` must be filled in, and a
 * number stays within its `min` and `max`. Everything else passes through for the API to validate.
 */
export const serverFieldsSchema = (groups: ServerFieldGroup[]) =>
  z.looseObject({}).superRefine((data, ctx) => {
    for (const field of serverFieldList(groups)) {
      // A hidden field is not part of the request, so it is not checked either.
      if (!isServerFieldVisible(field, data as Record<string, unknown>)) continue;
      const value = (data as Record<string, unknown>)[field.name];
      const label = typeof field.label === "string" ? field.label : "This field";
      if (isEmpty(value)) {
        if (field.required) ctx.addIssue({ code: "custom", path: [field.name], message: `${label} is required` });
        continue;
      }
      if (typeof value !== "number") continue;
      if (typeof field.min === "number" && value < field.min) {
        ctx.addIssue({ code: "custom", path: [field.name], message: `${label} must be at least ${field.min}` });
      }
      if (typeof field.max === "number" && value > field.max) {
        ctx.addIssue({ code: "custom", path: [field.name], message: `${label} cannot exceed ${field.max}` });
      }
    }
  });
