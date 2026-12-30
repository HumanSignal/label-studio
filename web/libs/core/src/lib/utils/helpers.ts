export const isFlagEnabled = (id: string, flagList: Record<string, boolean>, defaultValue = false) => {
  if (id in flagList) {
    return flagList[id] ?? defaultValue;
  }
  return defaultValue;
};

export const formDataToJPO = (formData: FormData) => {
  if (formData instanceof FormData) {
    return Object.fromEntries(formData.entries());
  }

  return formData;
};

export const isDefined = <T>(value: T | undefined | null): value is T => {
  return value !== null && value !== undefined;
};

/** Adds the subpath Label Studio is served under (from LABEL_STUDIO_HOST), if any, to a root-relative path. */
export const withBasePath = (path: string): string => {
  const hostname = window.APP_SETTINGS?.hostname;
  if (!hostname) return path;
  return new URL(hostname, window.location.href).pathname.replace(/\/+$/, "") + path;
};

export const userDisplayName = (user: Record<string, string> = {}) => {
  if (!user) return "";
  let { firstName, lastName, first_name, last_name, username, email } = user;

  if (first_name) {
    firstName = first_name;
  }
  if (last_name) {
    lastName = last_name;
  }

  return firstName || lastName
    ? [firstName, lastName]
        .filter((n) => !!n)
        .join(" ")
        .trim()
    : username || email || "";
};

const copyWithSelection = (text: string): boolean => {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    console.warn("[copyText] No clipboard API and no copy command available");
    return false;
  }
  const active = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  // Next to the focused element, so a dialog holding it does not take the focus move for a click outside.
  (active?.parentElement ?? document.body).appendChild(area);
  area.focus();
  area.select();
  try {
    return document.execCommand("copy");
  } catch (err) {
    console.warn("[copyText] Copy command failed:", err);
    return false;
  } finally {
    area.remove();
    active?.focus();
  }
};

/**
 * Copy a string to the clipboard, with the copy command where the page has no clipboard API (plain http).
 * Resolves to `true` on success and `false` if
 * the clipboard write was rejected (no permission, opaque-origin sandboxed
 * iframe without the `copyToClipboard` RPC capability, etc.).
 *
 * The promise is always resolved — never rejected — so callers that fire and
 * forget (e.g. `useCopyText`) cannot leak an "Unhandled (in promise) Error:
 * Clipboard write is not allowed in this embed" into the host page console.
 * The rejection reason is still logged via `console.warn` so it remains
 * debuggable.
 */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (!navigator?.clipboard?.writeText) return copyWithSelection(text);
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.warn("[copyText] Clipboard write rejected:", err);
    return false;
  }
};

export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
};

/**
 * Formats seconds into a human-readable time string.
 * Format: [n]h [n]m [n]s (omitting zero-value components)
 * Examples:
 *   36922 -> "10h 15m 22s"
 *   322   -> "5m 22s"
 *   45    -> "45s"
 *   3600  -> "1h"
 *   0.851 -> "<1s"
 *   0     -> ""
 */
export const formatTime = (totalSeconds: number): string => {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "";
  }

  // Sub-second durations are real values but floor to 0 seconds; render "<1s"
  // instead of an empty string so they don't show as a blank "—" (FIT-1670).
  if (totalSeconds < 1) {
    return "<1s";
  }

  const seconds = Math.floor(totalSeconds);

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts: string[] = [];

  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (minutes > 0) {
    parts.push(`${minutes}m`);
  }
  if (secs > 0) {
    parts.push(`${secs}s`);
  }

  return parts.join(" ");
};
