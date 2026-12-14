import { format, isValid } from "date-fns";
import { dateTimeFormat } from "./DateTimeCell";

/**
 * Most characters a Data Manager cell renders. Task data can hold megabytes of JSON
 * (e.g. base64 images), and the browser lays out every character of a text node even
 * when the cell clips it (~120 ms for 2.4 MB). The largest box, a grid card at one card
 * per row on a 1920 px screen, shows ~1,900 densely wrapped characters (~3,400 on an
 * ultrawide), so this cap never cuts visible text, and laying it out takes ~0.5 ms.
 */
export const MAX_CELL_TEXT_LENGTH = 10000;

export const valueToString = (value) => {
  if (typeof value === "string") return value;
  /* if undefined or null we'll treat it as empty string */
  if (value === undefined || value === null) return "";
  if (value instanceof Date && isValid(value)) return format(value, dateTimeFormat);

  try {
    /* JSON.stringify will handle JSON and non-strings, non-null, non-undefined.
       It returns undefined for functions, symbols and toJSON() => undefined (e.g. a
       column like data.constructor resolved through the prototype chain). */
    return JSON.stringify(value) ?? "";
  } catch {
    return "Error: Invalid JSON";
  }
};

/** `valueToString`, cut to `MAX_CELL_TEXT_LENGTH` characters with an ellipsis. */
export const valueToPreview = (value) => {
  const text = valueToString(value);
  if (text.length <= MAX_CELL_TEXT_LENGTH) return text;

  let end = MAX_CELL_TEXT_LENGTH;
  // Don't split a surrogate pair (e.g. an emoji) into a lone half.
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return `${text.slice(0, end)}…`;
};

export const StringCell = ({ value }) => {
  const style = {
    maxHeight: "100%",
    overflow: "hidden",
    fontSize: 12,
    lineHeight: "16px",
  };

  return <div style={style}>{valueToPreview(value)}</div>;
};
