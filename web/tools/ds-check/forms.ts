/**
 * The form gates. A form is built on the form kit (`@humansignal/app-common/forms`): these rules count what is not,
 * so a file's count may only go down and a new file starts at zero.
 */
import path from "node:path";
import {
  type ExpressionItem,
  type JsxChild,
  type JsxElement,
  readJsxElements,
} from "../../libs/ui/src/ds-manifest/jsx";
import type { Finding } from "./types";

/** The form kit: the only place that may import the form library, and where the `<form>` element lives. */
export const FORM_KIT = "libs/app-common/src/forms";

/** The form engines the kit replaces, as directories under a web root. */
export const FORM_ENGINES = [
  "apps/labelstudio/src/components/Form",
  "apps/labelstudio/src/components/SettingsSection",
  "libs/datamanager/src/components/Common/Form",
];

// What an engine's barrel exports besides its controls. The controls (Input, Select, Toggle) are local copies of
// design-system components and are counted by replaced-import.
const ENGINE_NAMES = new Set(["Form", "SaveButton", "FieldError", "SettingsSection"]);

const ENGINE_MESSAGE =
  "is an old form engine: build the form with useAppForm, Form and the bound fields from @humansignal/app-common/forms.";
const LIBRARY_MESSAGE =
  "is the form library behind the kit: import useAppForm, Form and the bound fields from @humansignal/app-common/forms.";
const RAW_FORM_MESSAGE =
  "A hand-rolled <form>: use Form with useAppForm from @humansignal/app-common/forms, which validates, submits and shows the API's errors.";

const IMPORT =
  /\bimport\s+(?:type\s+)?(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s*as\s+[\w$]+)?\s*from\s*["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']/g;
const RAW_FORM = /<form[\s>]/g;
const RAW_TAG = /<(input|textarea)\b/g;
// Inputs that are not text entry. A raw checkbox is already counted by raw-control.
const NOT_TEXT = /\btype=\{?["'](?:checkbox|radio|hidden|file|range|color|submit|button|image)["']/;

const lineAt = (source: string, index: number) => source.slice(0, index).split("\n").length;
const within = (file: string, dir: string) => file === dir || file.startsWith(`${dir}/`);
const stripModule = (p: string) => p.replace(/\.(tsx?|jsx?)$/, "").replace(/\/index$/, "");

/** The web-relative path an import points to, when it stays inside the web. */
function resolve(file: string, spec: string): string | undefined {
  if (spec.startsWith(".")) return stripModule(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
  if (spec.startsWith("@/")) return stripModule(`apps/labelstudio/src/${spec.slice(2)}`);
  if (/^(apps|libs)\//.test(spec)) return stripModule(spec);
  if (spec.startsWith("@humansignal/datamanager/")) return stripModule(`libs/datamanager/${spec.slice(25)}`);
  return undefined;
}

/** Whether an import of `target` with these names brings in an engine, and not only its controls. */
function importsEngine(target: string, names: string[], hasDefault: boolean): boolean {
  const engine = FORM_ENGINES.find((dir) => within(target, dir));
  if (!engine) return false;
  if (target !== engine) return !within(target, `${engine}/Elements`);
  return hasDefault || names.length === 0 || names.some((name) => ENGINE_NAMES.has(name));
}

const isComment = (source: string, index: number) => {
  const line = source.slice(source.lastIndexOf("\n", index) + 1, index).trimStart();
  return line.startsWith("//") || line.startsWith("*") || line.startsWith("/*") || line.startsWith("{/*");
};

/** The opening tag that starts at `index`, attributes included: up to its `/>`, or a fixed length when it has none. */
function openingTag(source: string, index: number) {
  const text = source.slice(index, index + 1200);
  const end = text.indexOf("/>");
  return end === -1 ? text.slice(0, 400) : text.slice(0, end);
}

export function formFindings(file: string, source: string): Finding[] {
  const out: Finding[] = [];
  const inKit = within(file, FORM_KIT);
  const inEngine = FORM_ENGINES.some((dir) => within(file, dir));

  for (const match of source.matchAll(IMPORT)) {
    const spec = match[3] ?? match[4];
    const line = lineAt(source, match.index ?? 0);
    if (
      !inKit &&
      (spec === "react-hook-form" || spec.startsWith("react-hook-form/") || spec.startsWith("@hookform/"))
    ) {
      out.push({ file, line, rule: "form-library-import", message: `${spec} ${LIBRARY_MESSAGE}` });
      continue;
    }
    if (inEngine) continue;
    const target = resolve(file, spec);
    if (!target) continue;
    const names = (match[2] ?? "")
      .split(",")
      .map((name) =>
        name
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0]
          .trim(),
      )
      .filter(Boolean);
    const namespace = match[0].includes("* as") || match[4] !== undefined;
    if (importsEngine(target, namespace ? [] : names, Boolean(match[1]))) {
      out.push({ file, line, rule: "form-engine-import", message: `${spec} ${ENGINE_MESSAGE}` });
    }
  }

  if (!/\.[jt]sx$/.test(file) || inKit || inEngine) return out;
  out.push(...kitFormFindings(file, source));

  for (const match of source.matchAll(RAW_FORM)) {
    if (isComment(source, match.index ?? 0)) continue;
    out.push({ file, line: lineAt(source, match.index ?? 0), rule: "raw-form", message: RAW_FORM_MESSAGE });
  }
  for (const match of source.matchAll(RAW_TAG)) {
    if (isComment(source, match.index ?? 0)) continue;
    if (match[1] === "input" && NOT_TEXT.test(openingTag(source, match.index ?? 0))) continue;
    const component = match[1] === "input" ? "Input" : "TextArea";
    out.push({
      file,
      line: lineAt(source, match.index ?? 0),
      rule: "raw-input",
      message: `Use ${component} from @humansignal/ui (FormInput or FormTextArea inside a form), not a raw <${match[1]}>.`,
    });
  }
  return out;
}

// Design-system controls that hold a value. Inside a kit Form they are bound through a Form* field or FormControl.
const VALUE_CONTROLS = new Set([
  "Input",
  "TextArea",
  "Select",
  "NumberInput",
  "Toggle",
  "Checkbox",
  "CheckboxGroup",
  "Radio",
  "RadioGroup",
]);
// Elements under which a control is bound: FormControl's render function, and the options of a bound group.
const BINDERS = new Set(["FormControl", "FormCheckboxGroup", "FormRadioGroup"]);
const KIT_FORM_IMPORT = /\bimport\s*\{[^}]*\bForm\b[^}]*\}\s*from\s*["']@humansignal\/app-common\/forms["']/;

// Text a form used to write by hand: FormSection gives a group its title and description, Typography the rest.
const RAW_TEXT_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "hr", "label"]);
const TEXT_STYLE =
  /(?:^|[\s"'`])(?:font-(?:bold|semibold|medium)|text-(?:headline|title|label|body)-[a-z]+)(?=$|[\s"'`])/;
const IMPORTANT = /(?:^|[\s"'`:])![a-z[]/;
// A kit field marks a piece of a form that is written outside its `<Form>`, such as a body held in a variable.
const KIT_FIELD = /^(?:Form[A-Z]\w*|ServerFields)$/;

const classNames = (element: JsxElement) => {
  const attribute = element.attributes.find((candidate) => candidate.name === "className");
  return attribute ? (attribute.literal ?? attribute.raw ?? "") : "";
};

const isSubmit = (element: JsxElement) =>
  element.attributes.some((attribute) => attribute.name === "type" && attribute.literal === "submit");

/**
 * What a form moved onto the kit must not keep. These rules look only inside a kit `<Form>`, so a page with other,
 * older forms is not made to move them too.
 */
function kitFormFindings(file: string, source: string): Finding[] {
  const out: Finding[] = [];
  if (/\.jsx$/.test(file) && countKitForms(source) > 0) {
    out.push({
      file,
      line: lineAt(source, source.search(/\buseAppForm\b/)),
      rule: "kit-form-jsx",
      message: "A form built on the kit is TypeScript: rename the file to .tsx so the schema types its fields.",
    });
  }
  if (!KIT_FORM_IMPORT.test(source)) return out;
  let elements: JsxElement[];
  try {
    elements = readJsxElements(source);
  } catch {
    return out;
  }

  const report = (element: JsxElement, finding: { rule: string; message: string }) =>
    out.push({ file, line: lineAt(source, element.start), ...finding });

  const visit = (element: JsxElement, bound: boolean) => {
    if (element.attributes.some((attribute) => attribute.name === "style")) {
      report(element, {
        rule: "kit-form-inline-style",
        message: "An inline style inside a Form: use classes, and let the Form set the spacing.",
      });
    }
    if (element.tag === "Button" && isSubmit(element)) {
      report(element, {
        rule: "kit-form-submit",
        message: "A submit button inside a Form: use FormActions, which carries the form's state.",
      });
    }
    const classes = classNames(element);
    if (RAW_TEXT_TAGS.has(element.tag) || (/^(?:div|span)$/.test(element.tag) && TEXT_STYLE.test(classes))) {
      report(element, {
        rule: "kit-form-raw-text",
        message:
          "Hand-written text inside a Form: a group's title and description go in FormSection, other text in Typography, a note in Message.",
      });
    }
    if (IMPORTANT.test(classes)) {
      report(element, {
        rule: "kit-form-override",
        message:
          "A forced (!) class inside a Form overrides the design system: use the component's own props or layout.",
      });
    }
    if (element.tag === "ErrorWrapper") {
      report(element, {
        rule: "kit-form-error",
        message: "A legacy error block inside a Form: the form shows its errors on the fields and in FormMessage.",
      });
    }
    if (VALUE_CONTROLS.has(element.tag) && !bound) {
      report(element, {
        rule: "kit-form-unbound",
        message: `A ${element.tag} inside a Form that is not bound to it: use its Form* field, or FormControl for anything else.`,
      });
    }
    const inner = bound || BINDERS.has(element.tag);
    for (const child of element.children) visitChild(child, inner);
  };
  const visitItems = (items: ExpressionItem[], bound: boolean) => {
    for (const item of items) {
      if (item.type === "jsx") visit(item.element, bound);
      else if (item.type === "group") visitItems(item.items, bound);
    }
  };
  const visitChild = (child: JsxChild, bound: boolean) => {
    if (child.kind === "expression") visitItems(child.items, bound);
    else if (child.kind !== "text") visit(child, bound);
  };

  const childElements = (element: JsxElement): JsxElement[] => {
    const found: JsxElement[] = [];
    const fromItems = (items: ExpressionItem[]) => {
      for (const item of items) {
        if (item.type === "jsx") found.push(item.element);
        else if (item.type === "group") fromItems(item.items);
      }
    };
    for (const child of element.children) {
      if (child.kind === "expression") fromItems(child.items);
      else if (child.kind !== "text") found.push(child);
    }
    return found;
  };
  const holds = (element: JsxElement, test: (tag: string) => boolean): boolean =>
    test(element.tag) || childElements(element).some((child) => holds(child, test));
  // A Form is checked whole. So is a piece of one written outside it; markup around a Form is left alone.
  const scan = (element: JsxElement) => {
    if (element.tag === "Form") visit(element, false);
    else if (holds(element, (tag) => tag === "Form")) childElements(element).forEach(scan);
    else if (holds(element, (tag) => KIT_FIELD.test(tag))) visit(element, false);
  };

  // A row of JSX given to an option as its `label` goes around the Select's own slot for custom rows.
  const OPTION_LABEL = /\blabel\s*:\s*\(?\s*$/;
  const isOptionLabel = (element: JsxElement) =>
    OPTION_LABEL.test(source.slice(Math.max(0, element.start - 80), element.start));

  const nested = new Set<JsxElement>();
  const collect = (element: JsxElement) =>
    childElements(element).forEach((child) => (nested.add(child), collect(child)));
  elements.forEach(collect);
  for (const element of elements) {
    if (nested.has(element)) continue;
    if (isOptionLabel(element)) {
      report(element, {
        rule: "kit-form-option-label",
        message:
          "An option's row written as its label: keep `label` as text and draw the row with the Select's optionRenderer.",
      });
      visit(element, true);
    } else scan(element);
  }
  return out;
}

/** Call sites of the kit's hook: one per form built on it. */
export const countKitForms = (source: string) => [...source.matchAll(/\buseAppForm\s*(?:<[^>(]*>)?\s*\(/g)].length;
