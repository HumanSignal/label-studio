/**
 * Browser-safe row-control size detection shared by `tools/ds-check/control-size.ts` and the Screen check
 * (`libs/interface-skills` in LSE). Kept out of `@humansignal/ui`'s runtime entrypoint so components do not bundle
 * the JSX reader.
 */
import { CONTROL_SIZES } from "./control-sizes";
import type { ExpressionItem, JsxChild, JsxElement } from "./jsx";

/** Sized controls that sit in a row. TextArea is left out: its height comes from its rows. */
export const ROW_CONTROLS: ReadonlySet<string> = new Set([
  "Button",
  "DateRangePickerTrigger",
  "Input",
  "InputFile",
  "MultiTreeSelectDropdown",
  "NumberInput",
  "SearchInput",
  "SegmentedControl",
  "Select",
  "TagAutocomplete",
]);

const attribute = (element: JsxElement, name: string) => element.attributes.find((attr) => attr.name === name);

/** The size a control renders at: the literal it passes, the default when it passes none, null when computed. */
function sizeOf(element: JsxElement, defaultSize: string): string | null {
  if (element.hasSpread) return null;
  const size = attribute(element, "size");
  if (!size) return defaultSize;
  return size.literal ?? null;
}

/**
 * Parents whose row holds controls of more than one size. `isControl` says which elements are sized controls (an
 * imported `Button`, a Screen's `EditorUI.Button`); a control without a `size` renders at `defaultSize`.
 */
export function mixedSizeRows(
  elements: JsxElement[],
  isControl: (element: JsxElement) => boolean,
  defaultSize: string = CONTROL_SIZES.default,
): { element: JsxElement; sizes: Set<string> }[] {
  /** Controls an expression contributes to a row: the control a condition or a pair of parentheses holds. */
  const expressionControls = (items: ExpressionItem[]): JsxElement[] => {
    const operator = (name: string, from = 0) =>
      items.findIndex((item, index) => index >= from && item.type === "operator" && item.operator === name);
    const comma = items.findLastIndex((item) => item.type === "operator" && item.operator === ",");
    if (comma !== -1) return expressionControls(items.slice(comma + 1));
    const question = operator("?");
    const arrow = operator("=>");
    if (arrow !== -1 && (question === -1 || arrow < question)) return [];
    if (question !== -1) {
      let depth = 0;
      for (let index = question + 1; index < items.length; index++) {
        const item = items[index];
        if (item.type !== "operator") continue;
        if (item.operator === "?") depth++;
        else if (item.operator === ":" && depth-- === 0) {
          return [
            ...expressionControls(items.slice(question + 1, index)),
            ...expressionControls(items.slice(index + 1)),
          ];
        }
      }
      return [];
    }
    const logical = items.findLastIndex(
      (item) =>
        item.type === "operator" && (item.operator === "&&" || item.operator === "||" || item.operator === "??"),
    );
    if (logical !== -1) return expressionControls(items.slice(logical + 1));
    if (items.length !== 1) return [];
    const [only] = items;
    if (only.type === "group") return expressionControls(only.items);
    return only.type === "jsx" ? elementControls(only.element) : [];
  };

  /** Controls an element contributes to its parent's row: itself, or the control a bare wrapper holds. */
  const elementControls = (element: JsxElement): JsxElement[] => {
    if (isControl(element)) return [element];
    // a wrapper that holds the control and nothing else, such as a div that gives a field its width
    if (element.kind !== "element" || element.children.length !== 1) return [];
    const [only] = element.children;
    if (only.kind === "text") return [];
    if (only.kind !== "expression") return isControl(only) ? [only] : [];
    const [item] = only.items;
    const holdsAnElement = only.items.length === 1 && item.type === "jsx" && item.element.kind === "element";
    return holdsAnElement ? [] : expressionControls(only.items);
  };

  const rowControls = (child: JsxChild): JsxElement[] => {
    if (child.kind === "text") return [];
    return child.kind === "expression" ? expressionControls(child.items) : elementControls(child);
  };

  const rows: { element: JsxElement; sizes: Set<string> }[] = [];
  for (const element of elements) {
    if (element.kind === "self-closing") continue;
    const sizes = new Set<string>();
    for (const control of element.children.flatMap(rowControls)) {
      const size = sizeOf(control, defaultSize);
      if (size) sizes.add(size);
    }
    if (sizes.size > 1) rows.push({ element, sizes });
  }
  return rows;
}
