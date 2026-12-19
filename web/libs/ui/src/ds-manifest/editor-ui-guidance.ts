/**
 * What code that reaches the design system through the global `EditorUI` (Custom Interface Screens and the built-in
 * templates) uses instead of a raw control or a browser dialog, and how a raw one is kept on purpose. No
 * dependencies and no Node imports: the template check in `tools/ds-check` and the Screen check the Interfaces agent
 * runs in the browser (`libs/interface-skills` in LSE) share these.
 */

/** The EditorUI replacement of each raw element the checks flag. */
export const RAW_CONTROL_GUIDANCE = {
  button: "Use EditorUI.Button (look filled, outlined or ghost; aria-label when icon-only), not a raw <button>.",
  select: "Use EditorUI.Select, not a raw <select>.",
  checkbox: "Use EditorUI.Checkbox (EditorUI.Toggle for a setting), not a raw checkbox input.",
  svg: "Use an EditorUI.Icons icon, not an inline <svg> (drawings and charts take a ds-allow-raw reason).",
  textarea: "Use EditorUI.TextArea, not a raw <textarea>.",
  table: "Use EditorUI.DataTable, not a raw <table>.",
  input:
    "Use EditorUI.Input, EditorUI.NumberInput or EditorUI.RadioGroup (one size per row, matching Button and Select), not a raw <input>.",
} as const;

/** Input types with no EditorUI equivalent to flag: sliders, colour pickers, hidden fields and file pickers. */
export const RAW_INPUT_TYPES_ALLOWED: ReadonlySet<string> = new Set(["range", "color", "hidden", "file"]);

/**
 * `window.confirm(…)`, `alert("…")` and the like. The sandbox has no allow-modals, so they never show. The lookbehinds
 * follow the name, so they only run where a name matched: this stays fast on a large Screen.
 */
export const SANDBOX_DIALOG_CALL =
  /\b(?:window|globalThis|self)\.(?:confirm|alert|prompt)\(|(?:confirm|alert|prompt)(?<![\w$.](?:confirm|alert|prompt))(?<!\bfunction\s+\w+)\(\s*["'`]/g;

/**
 * Where `SANDBOX_DIALOG_CALL` matches in `source`, found by first looking for the bare call (`confirm(`) and testing
 * the full pattern only around it: the full pattern is slow to run over a whole Screen.
 */
export function sandboxDialogCalls(source: string): { index: number; text: string }[] {
  const calls: { index: number; text: string }[] = [];
  for (const candidate of source.matchAll(/(?:confirm|alert|prompt)\(/g)) {
    const at = candidate.index ?? 0;
    const from = Math.max(0, at - 40);
    const pattern = new RegExp(SANDBOX_DIALOG_CALL.source, "g");
    for (const match of source.slice(from, at + candidate[0].length + 16).matchAll(pattern)) {
      const index = from + (match.index ?? 0);
      if (index + match[0].indexOf("(") === at + candidate[0].length - 1) calls.push({ index, text: match[0] });
    }
  }
  return calls;
}

export const SANDBOX_DIALOG_GUIDANCE =
  "The sandbox blocks confirm, alert and prompt (they return false / null): render EditorUI.ConfirmDialog, EditorUI.InfoDialog or EditorUI.ModalWindow.";

/** `ds-allow-raw: <reason>` keeps a raw control on purpose. */
export const ALLOW_RAW_MARKER = /ds-allow-raw:\s*\S/;

/** A line that holds only a comment, so a marker above a control covers that control and nothing further. */
const isCommentLine = (line: string) => /^\s*(\/\/|\/\*|\{\/\*)/.test(line);

/** Whether line `index` (0-based) carries a `ds-allow-raw:` reason, on the line or on a comment line right above. */
export const isRawAllowed = (lines: readonly string[], index: number): boolean =>
  ALLOW_RAW_MARKER.test(lines[index] ?? "") ||
  (index > 0 && isCommentLine(lines[index - 1]) && ALLOW_RAW_MARKER.test(lines[index - 1]));
