/**
 * The control size rules of `ds:check`. Controls from @humansignal/ui share one size scale
 * (`CONTROL_SIZES`): a row uses one size, and the height comes from the `size` prop alone.
 *   - controls that share a parent and pass different sizes;
 *   - a height forced on a control with a class, an inline style or one of its CSS variables.
 */
import { CONTROL_SIZE_NAMES, CONTROL_SIZES } from "../../libs/ui/src/ds-manifest/control-sizes";
import { ROW_CONTROLS, mixedSizeRows } from "../../libs/ui/src/ds-manifest/control-size-rows";
import { type JsxElement, readJsxElements } from "../../libs/ui/src/ds-manifest/jsx";
import type { Finding } from "./types";

export { ROW_CONTROLS, mixedSizeRows };
export const CONTROL_SIZE_RULE = "control-size";

/** The variables the controls size themselves with. Outside the design system nothing sets them. */
const HEIGHT_VARIABLES =
  /(--(?:select-trigger-height|multi-tree-trigger-height|field-height|segmented-height|search-height|tag-trigger-min-height|textarea-row-height))["']?\s*:/g;
const UI_IMPORT = /import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*["']@humansignal\/ui["']/g;
const HEIGHT_CLASS = /(?:^|\s)!?(?:min-h|max-h|h)-[\w.[\]%-]+/;

const SIZE_WORDS = CONTROL_SIZE_NAMES.join(", ");
const mixedMessage = (sizes: string[]) =>
  `Controls in the same row use different sizes (${sizes.join(", ")}). ${CONTROL_SIZES.rule}`;
const HEIGHT_MESSAGE = `A height forced on a design-system control: the height comes from its size prop (${SIZE_WORDS}).`;
const VARIABLE_MESSAGE = `A design-system control's height variable set outside the design system: pass its size prop (${SIZE_WORDS}) instead.`;

const lineAt = (source: string, index: number) => source.slice(0, index).split("\n").length;

/** Local names of the row controls this file imports from @humansignal/ui. */
function importedControls(source: string): Set<string> {
  const names = new Set<string>();
  for (const [, bindings] of source.matchAll(UI_IMPORT)) {
    for (const binding of bindings.split(",")) {
      const [imported, local = imported] = binding
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/);
      if (ROW_CONTROLS.has(imported)) names.add(local);
    }
  }
  return names;
}

const attribute = (element: JsxElement, name: string) => element.attributes.find((attr) => attr.name === name);

export function controlSizeFindings(file: string, source: string): Finding[] {
  if (!/@humansignal\/ui/.test(source) || !/\.(?:[jt]sx|js)$/.test(file)) return [];
  const controls = importedControls(source);
  if (!controls.size) return [];
  const isControl = (element: JsxElement) => element.kind !== "fragment" && controls.has(element.tag);
  const elements = readJsxElements(source);
  const out: Finding[] = mixedSizeRows(elements, isControl).map(({ element, sizes }) => ({
    file,
    line: lineAt(source, element.start),
    rule: CONTROL_SIZE_RULE,
    message: mixedMessage(CONTROL_SIZE_NAMES.filter((name) => sizes.has(name))),
  }));
  for (const element of elements) {
    if (!isControl(element)) continue;
    const className = attribute(element, "className")?.literal;
    const style = attribute(element, "style")?.raw ?? "";
    if ((className && HEIGHT_CLASS.test(className)) || /\b(?:minHeight|maxHeight|height)\s*:/.test(style)) {
      out.push({ file, line: lineAt(source, element.start), rule: CONTROL_SIZE_RULE, message: HEIGHT_MESSAGE });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

/** A control's height variable declared in app code, in a stylesheet or an inline style. */
export function heightVariableFindings(file: string, source: string): Finding[] {
  return [...source.matchAll(HEIGHT_VARIABLES)].map((match) => ({
    file,
    line: lineAt(source, match.index ?? 0),
    rule: CONTROL_SIZE_RULE,
    message: VARIABLE_MESSAGE,
  }));
}
