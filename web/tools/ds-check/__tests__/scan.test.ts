import path from "node:path";
import { describe, expect, test } from "bun:test";
import { COLOR_DATA_FILES, buildContext, scanSource } from "../scan";

const repoRoot = "/repo";
const webRoot = "/repo/services/lse/web";
const ctxManifest = {
  components: {
    Badge: {
      name: "Badge",
      exports: ["Badge"],
      replaces: ["services/lse/web/apps/labelstudio/src/components/Tag/Tag.jsx"],
    },
    Dropdown: {
      name: "Dropdown",
      exports: ["Dropdown"],
      replaces: ["services/lse/web/apps/labelstudio/src/components/Menu", 'jsx:<span className="menu">'],
    },
    Callout: {
      name: "Callout",
      exports: ["Callout", "CalloutTitle"],
      replaces: [],
      deprecated: { replaced_by: "Message", reason: "" },
    },
    Message: { name: "Message", exports: ["Message"], replaces: [] },
  },
};
const ctx = buildContext({
  repoRoot,
  webRoot,
  tokenNames: new Set(["--color-neutral-content", "--spacing-base"]),
  manifest: ctxManifest,
  isDirectory: (abs) => abs.endsWith("/components/Menu"),
});

const file = path.join(webRoot, "apps/labelstudio/src/pages/Page.tsx");
const rules = (source: string, at = file) => scanSource(at, source, ctx).map((f) => f.rule);

describe("ds-check scanner", () => {
  test("colour literals in tsx and css", () => {
    expect(rules(`const a = { color: "#fff", b: "rgba(0,0,0,.2)" };`)).toEqual(["color-literal", "color-literal"]);
    expect(rules(".a { color: #12345678; background: hsl(0 0% 0%); }", file.replace(".tsx", ".module.css"))).toEqual([
      "color-literal",
      "color-literal",
    ]);
  });

  test("a raw token with an alpha is a token, a literal with one is not", () => {
    const css =
      ".a { box-shadow: 0 1px rgb(var(--color-neutral-shadow-raw) / 10%); color: rgba( var( --color-primary-shadow-raw ), 0.5); }";
    expect(rules(css, file.replace(".tsx", ".css"))).not.toContain("color-literal");
    expect(rules("const shadow = `0 0 0 2px rgb(var(--color-primary-border-subtle-raw) / 20%)`;")).toEqual([]);
    expect(
      rules(".a { color: rgb(0 0 0 / 10%); background: rgba(var(--local), 0.5); }", file.replace(".tsx", ".css")),
    ).toEqual(["color-literal", "color-literal"]);
  });

  test("colour data files are not styling; any other file still counts", () => {
    const source = `export const colorNames = { red: "#ff0000" };`;
    for (const data of Object.keys(COLOR_DATA_FILES)) expect(rules(source, path.join(webRoot, data))).toEqual([]);
    expect(rules(source, path.join(webRoot, "apps/labelstudio/src/config/Other.ts"))).toEqual(["color-literal"]);
  });

  test("css comments and url() payloads never count", () => {
    const css = "/* #fff */ .a { background: url(data:image/svg+xml;#abc); }";
    expect(rules(css, file.replace(".tsx", ".css"))).toEqual([]);
  });

  test("unknown tokens in css; known tokens pass", () => {
    const css = ".a { color: var(--color-neutral-content); padding: var(--spacing-huge); }";
    expect(rules(css, file.replace(".tsx", ".css"))).toEqual(["unknown-token"]);
  });

  test("legacy Icon* imports, Phosphor *Icon imports pass", () => {
    expect(rules(`import { IconCross, CheckIcon } from "@humansignal/icons";`)).toEqual(["legacy-icon"]);
  });

  test("imports of a replaced file, relative or aliased", () => {
    expect(rules(`import { Tag } from "../components/Tag/Tag";`)).toEqual(["replaced-import"]);
    expect(rules(`import Tag from "apps/labelstudio/src/components/Tag/Tag";`)).toEqual(["replaced-import"]);
    expect(rules(`import { Tag } from "../components/Tagger";`)).toEqual([]);
  });

  test("imports through the app alias @/", () => {
    expect(rules(`import { Tag } from "@/components/Tag/Tag";`)).toEqual(["replaced-import"]);
    expect(rules(`import { Menu } from "@/components/Menu";`)).toEqual(["replaced-import"]);
    expect(rules(`import { x } from "@/utils/x";`)).toEqual([]);
  });

  test("imports inside a replaced directory", () => {
    expect(rules(`import { Menu } from "../components/Menu/Menu";`)).toEqual(["replaced-import"]);
    expect(rules(`import { Menu } from "../components/Menu";`)).toEqual(["replaced-import"]);
  });

  test("imports of a retired copy still count, so an older commit that has the file is measured", () => {
    const retiredCtx = buildContext({
      repoRoot,
      webRoot,
      tokenNames: new Set(),
      manifest: {
        components: {
          ModalWindow: {
            name: "ModalWindow",
            exports: ["ModalWindow"],
            replaces: [],
            retired: ["services/lse/web/apps/labelstudio/src/components/Modal/Modal.tsx"],
          },
        },
      },
      isDirectory: () => false,
    });
    const found = scanSource(file, `import { Modal } from "../components/Modal/Modal";`, retiredCtx);
    expect(found.map((f) => `${f.rule} ${f.message.split(" ")[0]}`)).toEqual([
      "replaced-import ../components/Modal/Modal",
    ]);
  });

  test("the replaced file itself does not count its own sibling imports as replaced", () => {
    const self = path.join(webRoot, "apps/labelstudio/src/components/Menu/Menu.jsx");
    expect(rules(`import { MenuItem } from "./MenuItem";`, self)).toEqual([]);
  });

  test("imports through the @humansignal/<lib>/... alias", () => {
    expect(rules(`import { Tag } from "@humansignal/labelstudio/src/components/Tag/Tag";`)).toEqual([]);
    const aliasCtx = buildContext({
      repoRoot,
      webRoot,
      tokenNames: new Set(),
      manifest: {
        components: {
          Dropdown: {
            name: "Dropdown",
            exports: ["Dropdown"],
            replaces: ["services/lso/web/libs/datamanager/src/components/Common/Menu/Menu.jsx"],
          },
        },
      },
      isDirectory: () => false,
    });
    const found = scanSource(
      file,
      `import { Menu } from "@humansignal/datamanager/src/components/Common/Menu/Menu";`,
      aliasCtx,
    );
    expect(found.map((f) => f.rule)).toEqual(["replaced-import"]);
  });

  test("names imported through a barrel that re-exports a replaced file", () => {
    const barrelCtx = buildContext({
      repoRoot,
      webRoot,
      tokenNames: new Set(),
      manifest: ctxManifest,
      isDirectory: (abs) => abs.endsWith("/components/Menu"),
      readBarrel: (abs) =>
        abs.endsWith("/src/components")
          ? `export { Tag } from "./Tag/Tag";\nexport { Menu } from "./Menu/Menu";\nexport { Userpic } from "./Userpic";`
          : null,
    });
    const found = scanSource(file, `import { Menu, Userpic, Tag as T } from "../components";`, barrelCtx);
    expect(found.map((f) => `${f.rule} ${f.message.split(" ")[0]}`)).toEqual([
      "replaced-import Menu",
      "replaced-import Tag",
    ]);
  });

  describe("names imported through nested barrels", () => {
    const formManifest = {
      components: {
        Label: {
          name: "Label",
          exports: ["Label"],
          replaces: ["services/lse/web/apps/labelstudio/src/components/Form/Elements/Label/Label.tsx"],
        },
        Space: {
          name: "Space",
          exports: ["Space"],
          replaces: ["services/lse/web/apps/labelstudio/src/components/Space/Space.tsx"],
        },
      },
    };
    const barrels: Record<string, string> = {
      "/src/components/Form": `export * from "./Elements";\nexport { default as Form } from "./Form";`,
      "/src/components/Form/Elements": `export { default as Label } from "./Label/Label";\nexport { default as Input } from "./Input/Input";`,
      "/src/components/layout": `export * from "../Space/Space";\nexport * from "./Columns";`,
      "/src/components/loop-a": `export * from "../loop-b";`,
      "/src/components/loop-b": `export * from "../loop-a";`,
    };
    const formCtx = buildContext({
      repoRoot,
      webRoot,
      tokenNames: new Set(),
      manifest: formManifest,
      isDirectory: () => false,
      readBarrel: (abs) => Object.entries(barrels).find(([dir]) => abs.endsWith(dir))?.[1] ?? null,
      exportsName: (abs, name) => abs.endsWith("/components/Space/Space") && name === "Space",
    });
    const found = (source: string) =>
      scanSource(file, source, formCtx).map((f) => `${f.rule} ${f.message.split(" ")[0]}`);

    test("export * into a barrel that re-exports the copy as a default", () => {
      // Form itself is the engine, counted by its own rule; the copy it re-exports is Label.
      expect(found(`import { Label, Input, Form } from "../components/Form";`)).toEqual([
        "replaced-import Label",
        "form-engine-import ../components/Form",
      ]);
    });

    test("the barrel reached through the @/ and baseUrl aliases", () => {
      expect(found(`import { Label } from "@/components/Form";`)).toEqual(["replaced-import Label"]);
      expect(found(`import { Label } from "apps/labelstudio/src/components/Form";`)).toEqual(["replaced-import Label"]);
    });

    test("export * of the copy itself counts only the names that copy exports", () => {
      expect(found(`import { Space, Columns } from "../components/layout";`)).toEqual(["replaced-import Space"]);
    });

    test("barrels that re-export each other end without a finding", () => {
      expect(found(`import { Label } from "../components/loop-a";`)).toEqual([]);
    });
  });

  test("default and named imports together, and re-exports, are read", () => {
    expect(rules(`import Icons, { IconCross } from "@humansignal/icons";`)).toEqual(["legacy-icon"]);
    expect(rules(`export { IconCross } from "@humansignal/icons";`)).toEqual(["legacy-icon"]);
  });

  test("deprecated components imported from the DS", () => {
    expect(rules(`import { Callout, Message, CalloutTitle } from "@humansignal/ui";`)).toEqual([
      "deprecated-import",
      "deprecated-import",
    ]);
  });

  test("shad and direct Phosphor imports", () => {
    expect(rules(`import { Card } from "@humansignal/shad/components/ui/card";`)).toEqual(["shad-import"]);
    expect(rules(`import { Tabs } from "@humansignal/ui/shad/tabs";`)).toEqual(["shad-import"]);
    expect(rules(`import { X } from "@phosphor-icons/react";`)).toEqual(["phosphor-import"]);
  });

  test("path imports of @humansignal/ui internals", () => {
    expect(rules(`import { ModalWindow, Dialog } from "@humansignal/ui/lib/modal-window/modal-window";`)).toEqual([
      "internal-import",
    ]);
    expect(rules(`import { Card } from "@humansignal/ui/lib/card-new/card";`)).toEqual(["internal-import"]);
    expect(rules(`import type { SelectOption } from "@humansignal/ui/lib/select/types";`)).toEqual(["internal-import"]);
    expect(rules(`import { Button } from "@humansignal/ui";`)).toEqual([]);
    expect(rules(`import { Tabs } from "@humansignal/ui/shad/tabs";`)).toEqual(["shad-import"]);
    // stylesheet entry points and asset files are not component internals
    expect(rules(`import "@humansignal/ui/src/tailwind.css";`)).toEqual([]);
    expect(rules(`import "@humansignal/ui/src/styles.prefix.css";`)).toEqual([]);
    expect(rules(`import Star from "@humansignal/ui/src/assets/icons/star.svg";`)).toEqual([]);
    const inside = path.join(webRoot, "libs/ui/src/lib/dropdown/dropdown.tsx");
    expect(rules(`import { ModalWindow } from "@humansignal/ui/lib/modal-window/modal-window";`, inside)).toEqual([]);
    const [finding] = scanSource(
      file,
      `import { ModalWindow } from "@humansignal/ui/lib/modal-window/modal-window";`,
      ctx,
    );
    expect(finding.message).toContain(`"@humansignal/ui"`);
  });

  test("Tailwind primitive palette and numeric spacing classes", () => {
    expect(rules('<div className="bg-grape-600 p-4" />')).toEqual(["tailwind-primitive", "tailwind-primitive"]);
    expect(
      rules('<div className="bg-primary-background p-tight w-4 h-4 z-10 grid-cols-2 md:p-base gap-0 m-0 text-2xl" />'),
    ).toEqual([]);
    expect(
      rules('cn("text-red-500", open && "hover:bg-blue-100", `-mt-1 gap-x-2.5 p-[12px] bg-sand-200`)'),
    ).toHaveLength(6);
    expect(rules("// text-red-500 in a comment\n/* p-4 */")).toEqual([]);
    const out = scanSource(file, '<div className="dark:text-neutral-800 gap-2" />', ctx);
    expect(out.map((f) => f.message)).toEqual([
      "Tailwind primitive colour class dark:text-neutral-800: use a semantic colour class (bg-primary-background, text-neutral-content, border-neutral-border…).",
      "Tailwind numeric spacing class gap-2: use a spacing token class (p-tight, gap-base, m-wide…).",
    ]);
    expect(rules("a { @apply p-4 bg-red-500; }", path.join(webRoot, "apps/labelstudio/src/a.css"))).toEqual([]);
  });

  test("ds-allow-spacing with a reason allows spacing on its line and the next, never colours", () => {
    expect(rules('<div className="pb-[30vh]" /> {/* ds-allow-spacing: lifts above centre */}')).toEqual([]);
    expect(rules('// ds-allow-spacing: editor gutter\nconst PAD = "px-[54px]";')).toEqual([]);
    expect(rules('// ds-allow-spacing: editor gutter\nconst A = "px-[54px]";\nconst B = "p-3";')).toEqual([
      "tailwind-primitive",
    ]);
    expect(rules('// ds-allow-spacing:\nconst PAD = "px-[54px]";')).toEqual(["tailwind-primitive"]);
    expect(rules('<a className="pb-[30vh]" /> {/* ds-allow-spacing: lifts */}\n<b className="p-3" />')).toEqual([
      "tailwind-primitive",
    ]);
    expect(rules('// ds-allow-spacing: decoration\n<i className="ml-[2%] text-red-500" />')).toEqual([
      "tailwind-primitive",
    ]);
  });

  test("dialogs opened from a function", () => {
    expect(
      rules(
        [
          'confirm({ title: "Delete?", onOk });',
          'info({ title: "Saved" });',
          "modal({",
          '  title: "Shortcuts",',
          "});",
          'Modal.confirm({ title: "Delete?" });',
          "standaloneModal(props);",
        ].join("\n"),
      ),
    ).toEqual(Array(5).fill("imperative-dialog"));
    expect(
      rules(
        [
          "logger.info({ saved: true });",
          "function info({ title }) {}",
          "// confirm({ title }) in a comment",
          "<ConfirmDialog open onConfirm={onOk} />",
        ].join("\n"),
      ),
    ).toEqual([]);
    const [finding] = scanSource(file, "\nconfirm({ title });", ctx);
    expect(finding.line).toBe(2);
    expect(finding.message).toContain("ConfirmDialog");
  });

  test("the antd Modal is replaced by the DS dialogs", () => {
    expect(rules('import { Modal, Table } from "antd";')).toEqual(["replaced-import"]);
    expect(rules('import Modal from "antd/es/modal";\nimport { Modal as M } from "antd/lib/modal";')).toEqual([
      "replaced-import",
      "replaced-import",
    ]);
    expect(rules('import { Table, Tabs } from "antd";')).toEqual([]);
    const [finding] = scanSource(file, 'import { Modal } from "antd";', ctx);
    expect(finding.message).toContain("ModalWindow");
  });

  test("Radix dialog primitives and native browser dialogs", () => {
    expect(rules('import * as DialogPrimitive from "@radix-ui/react-dialog";')).toEqual(["replaced-import"]);
    expect(rules('import { Root } from "@radix-ui/react-alert-dialog";')).toEqual(["replaced-import"]);
    expect(rules('import * as Popover from "@radix-ui/react-popover";')).toEqual([]);
    expect(rules('if (window.confirm("Delete?")) remove();\nwindow.alert("Saved");\nwindow.prompt("Name?");')).toEqual(
      Array(3).fill("imperative-dialog"),
    );
    expect(rules('// window.confirm("in a comment")\nconst confirmed = settings.confirm;')).toEqual([]);
    const router = path.join(webRoot, "apps/labelstudio/src/app/App.jsx");
    expect(rules("callbackWrapper(window.confirm(message));", router)).toEqual([]);
    const [finding] = scanSource(file, 'import * as D from "@radix-ui/react-dialog";', ctx);
    expect(finding.message).toContain("ModalWindowCloseButton");
  });

  test("hand-built modal overlays", () => {
    const css = path.join(webRoot, "apps/labelstudio/src/pages/Page.module.css");
    const scrim = ".overlay {\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  background: rgba(0, 0, 0, 0.4);\n}";
    expect(rules(scrim, css)).toContain("hand-built-overlay");
    expect(
      rules(
        ".mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: hsla(0, 0%, 0%, 0.5); }",
        css,
      ),
    ).toContain("hand-built-overlay");
    // A fullscreen panel with an opaque surface is not a modal backdrop.
    expect(
      rules(".full {\n  position: fixed;\n  inset: 0;\n  background: var(--color-neutral-surface);\n}", css),
    ).not.toContain("hand-built-overlay");
    expect(rules('<div className="fixed inset-0 z-50 bg-black/40" onClick={onClose} />')).toEqual([
      "hand-built-overlay",
    ]);
    expect(rules('<div className="fixed inset-0 bg-neutral-surface" />')).toEqual([]);
  });

  test("bare native dialogs and hand-built modal dialogs", () => {
    expect(
      rules('if (confirm(\'Clear all regions?\')) clear();\nalert(`Saved ${n}`);\nconst v = prompt("Level?", "");'),
    ).toEqual(Array(3).fill("imperative-dialog"));
    expect(rules('function confirm(message) {}\nconst ok = confirm(options);\nthis.alert("x");')).toEqual([]);
    expect(rules('<div role="dialog" aria-modal="true" />')).toEqual(["hand-built-overlay"]);
    expect(rules('<div role="dialog" aria-modal={!floating} />')).toEqual(["hand-built-overlay"]);
    expect(rules("React.createElement('div', { role: 'dialog', 'aria-modal': true })")).toEqual(["hand-built-overlay"]);
    expect(rules('<div role="dialog" aria-modal="false" />')).toEqual([]);
  });

  test("findings carry the line and a message naming the replacement", () => {
    const [finding] = scanSource(file, `\n\nimport { Tag } from "../components/Tag/Tag";`, ctx);
    expect(finding.line).toBe(3);
    expect(finding.file).toBe("apps/labelstudio/src/pages/Page.tsx");
    expect(finding.message).toContain("Badge");
  });
});
