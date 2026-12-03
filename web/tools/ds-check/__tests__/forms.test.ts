import { describe, expect, test } from "bun:test";
import { countKitForms, formFindings } from "../forms";

const rules = (file: string, source: string) => formFindings(file, source).map((finding) => finding.rule);
const page = "apps/labelstudio/src/pages/Settings/Page.tsx";

describe("form-engine-import", () => {
  test("flags the engine through its barrel, a subpath and the alias", () => {
    expect(rules(page, 'import { Form, Input } from "../../components/Form";')).toEqual(["form-engine-import"]);
    expect(rules(page, 'import Form from "../../components/Form/Form";')).toEqual(["form-engine-import"]);
    expect(rules(page, 'import { SaveButton } from "@/components/Form";')).toEqual(["form-engine-import"]);
    expect(rules(page, 'import { FormSubmissionContext } from "@/components/Form/FormContext";')).toEqual([
      "form-engine-import",
    ]);
    expect(
      rules("libs/datamanager/src/components/Toolbar/Actions.jsx", 'import { Form } from "../Common/Form";'),
    ).toEqual(["form-engine-import"]);
    expect(rules(page, 'const { Form } = require("../../components/Form");')).toEqual(["form-engine-import"]);
  });

  test("leaves the engine's controls to replaced-import, and the engine's own files alone", () => {
    expect(rules(page, 'import { Input, Toggle } from "../../components/Form";')).toEqual([]);
    expect(rules(page, 'import { RadioGroup } from "@/components/Form/Elements/RadioGroup/RadioGroup";')).toEqual([]);
    expect(rules("apps/labelstudio/src/components/Form/FormBuilder.tsx", 'import Form from "./Form";')).toEqual([]);
    expect(rules(page, 'import { Form } from "@humansignal/app-common/forms";')).toEqual([]);
    // SettingsSection holds no form any more: it is the layout of sections that save on their own terms.
    expect(rules(page, 'import { SettingsSection } from "@/components/SettingsSection";')).toEqual([]);
  });
});

describe("form-library-import", () => {
  test("flags the form library everywhere but in the kit", () => {
    expect(rules(page, 'import { useForm } from "react-hook-form";')).toEqual(["form-library-import"]);
    expect(rules(page, 'import { zodResolver } from "@hookform/resolvers/zod";')).toEqual(["form-library-import"]);
    expect(rules("libs/app-common/src/forms/use-app-form.ts", 'import { useForm } from "react-hook-form";')).toEqual(
      [],
    );
  });
});

describe("raw-form and raw-input", () => {
  test("flags a hand-rolled form and its plain text entry", () => {
    const source = [
      "export const Page = () => (",
      "  <form onSubmit={save}>",
      '    <input name="title" />',
      '    <input type="email" name="email" />',
      '    <textarea name="notes" />',
      "  </form>",
      ");",
    ].join("\n");
    const found = formFindings(page, source);
    expect(found.map((finding) => [finding.rule, finding.line])).toEqual([
      ["raw-form", 2],
      ["raw-input", 3],
      ["raw-input", 4],
      ["raw-input", 5],
    ]);
    expect(found[1].message).toContain("Use Input from @humansignal/ui");
    expect(found[3].message).toContain("Use TextArea from @humansignal/ui");
  });

  test("skips inputs that are not text entry, comments, the kit and plain modules", () => {
    expect(rules(page, '<input type="checkbox" />\n<input type="file" />\n<input type={"hidden"} />')).toEqual([]);
    expect(rules(page, "// <form> is rendered by the kit\n/* <input /> */")).toEqual([]);
    expect(rules("libs/app-common/src/forms/form.tsx", "<form noValidate>")).toEqual([]);
    expect(rules("apps/labelstudio/src/utils/html.ts", 'const tag = "<form>";')).toEqual([]);
    expect(rules(page, "{/* <input /> is drawn by the kit */}")).toEqual([]);
    // The type comes after a handler whose type has angle brackets, and after a long list of attributes.
    expect(
      rules(
        page,
        `<input onChange={(e: ChangeEvent<HTMLInputElement>) => set(e)} ${"a ".repeat(300)} type="checkbox" />`,
      ),
    ).toEqual([]);
  });
});

describe("countKitForms", () => {
  test("counts each call of the kit's hook", () => {
    expect(countKitForms("const a = useAppForm({ schema });\nconst b = useAppForm<Values>({ schema });")).toBe(2);
    expect(countKitForms('import { useAppForm } from "@humansignal/app-common/forms";')).toBe(0);
  });
});

describe("kit-form rules", () => {
  const kit =
    'import { Form, FormActions, FormControl, FormCheckboxGroup, useAppForm } from "@humansignal/app-common/forms";\n';

  test("flag what a moved form keeps inside its Form", () => {
    const source = `${kit}export const Page = () => (
  <Form form={form} style={{ maxWidth: 800 }}>
    <Select value={value} onChange={setValue} />
    <ErrorWrapper title="Failed" />
    <Button type="submit">Save</Button>
  </Form>
);`;
    expect(rules(page, source).sort()).toEqual([
      "kit-form-error",
      "kit-form-inline-style",
      "kit-form-submit",
      "kit-form-unbound",
    ]);
  });

  test("leave bound controls, FormActions and everything outside a kit Form alone", () => {
    const source = `${kit}export const Page = () => (
  <>
    <Form form={form}>
      <FormControl form={form} name="mode">{(field) => <Select value={field.value} onChange={field.onChange} />}</FormControl>
      <FormCheckboxGroup form={form} name="actions"><Checkbox value="a" label="A" /></FormCheckboxGroup>
      <FormActions />
    </Form>
    <Select value={filter} onChange={setFilter} style={{ width: 200 }} />
    <Button type="submit">Search</Button>
  </>
);`;
    expect(rules(page, source)).toEqual([]);
  });

  test("flag hand-written titles and text, and forced classes, inside a Form", () => {
    const source = `${kit}export const Page = () => (
  <Form form={form}>
    <div className="font-bold">Allowed origins</div>
    <p className="text-neutral-content-subtler">Which origins may load.</p>
    <h3>Permissions</h3>
    <FormCheckboxGroup form={form} name="actions" className="!grid grid-cols-2"><Checkbox value="a" label="A" /></FormCheckboxGroup>
    <div className="grid grid-cols-2 gap-tight"><code>src</code><a href="/docs">Docs</a></div>
  </Form>
);`;
    expect(rules(page, source).sort()).toEqual([
      "kit-form-override",
      "kit-form-raw-text",
      "kit-form-raw-text",
      "kit-form-raw-text",
    ]);
  });

  test("check a piece of a form written outside its Form, and leave the page around a Form alone", () => {
    const source = `${kit}export const Page = () => {
  const body = (
    <>
      <div className="font-bold">Mode</div>
      <FormCheckboxGroup form={form} name="actions"><Checkbox value="a" label="A" /></FormCheckboxGroup>
    </>
  );
  return (
    <div>
      <h3 className="font-bold">Another, older section of the page</h3>
      <p>Not part of the form.</p>
      <Form form={form}>{body}<FormActions /></Form>
    </div>
  );
};`;
    expect(rules(page, source)).toEqual(["kit-form-raw-text"]);
  });

  test("flag an option row written as the option's label, and what it forces", () => {
    const source = `${kit}const options = defs.map((def) => ({
  value: def.value,
  label: (
    <div>
      <Typography className="!font-semibold">{def.label}</Typography>
    </div>
  ),
}));
const renderOption = ({ option }) => <Typography variant="label">{option.label}</Typography>;
export const Page = () => (<Form form={form}><FormActions /></Form>);`;
    expect(rules(page, source).sort()).toEqual(["kit-form-option-label", "kit-form-override"]);
  });

  test("leave an older form's Form, from another engine, alone", () => {
    const source = `import { Form } from "../../components/Form";
export const Page = () => (<Form><Select value={v} /><Button type="submit">Save</Button></Form>);`;
    expect(rules(page, source)).toEqual(["form-engine-import"]);
  });

  test("flag a kit form left in a .jsx file", () => {
    const source = `${kit}export const Page = () => { const form = useAppForm({ schema }); return null; };`;
    expect(rules("apps/labelstudio/src/pages/Settings/Page.jsx", source)).toEqual(["kit-form-jsx"]);
    expect(rules(page, source)).toEqual([]);
  });
});
