/**
 * Raw controls in the built-in Custom Interface templates (the system template catalog).
 *
 * The templates live outside the web folders and are written both as JSX and as `React.createElement`, so the
 * Biome plugins never see them. Each template reaches the design system through the global `EditorUI`. A control
 * that has no EditorUI equivalent stays raw with a `ds-allow-raw: <reason>` comment on its line, or on a comment line
 * right above it.
 */
import fs from "node:fs";
import path from "node:path";
import {
  RAW_CONTROL_GUIDANCE,
  RAW_INPUT_TYPES_ALLOWED,
  SANDBOX_DIALOG_CALL,
  SANDBOX_DIALOG_GUIDANCE,
  isRawAllowed,
} from "../../libs/ui/src/ds-manifest/editor-ui-guidance";
import type { Finding } from "./types";

export const TEMPLATE_CATALOG = "services/lse/label_studio_enterprise/lse_interfaces/system_template_catalog";

export const TEMPLATE_RULE = "template-raw-control";
export const TEMPLATE_DIALOG_RULE = "template-dialog";

// The template iframe is sandboxed without allow-modals: confirm and prompt return false / null and show nothing.
const DIALOGS: { pattern: RegExp; message: string }[] = [
  { pattern: SANDBOX_DIALOG_CALL, message: SANDBOX_DIALOG_GUIDANCE },
  {
    pattern: /["']?aria-modal["']?\s*[:=]\s*(?:\{\s*)?(?!["']?false\b)(?!undefined\b)[^\s,}>]+/g,
    message: "A hand-built modal dialog: render EditorUI.ModalWindow, which draws the scrim.",
  },
  {
    pattern:
      /position:\s*["']?(?:fixed|absolute)\b(?=[^}\n]*\binset:\s*["']?0\b)(?=[^}\n]*\bbackground(?:-color)?:\s*["']?(?:rgba|hsla)\([^)]*,\s*0?\.\d+\s*\))/g,
    message: "A hand-built modal backdrop: render EditorUI.ModalWindow, which draws the scrim.",
  },
];

const RAW_CONTROLS: { pattern: RegExp; message: string }[] = [
  { pattern: /<button\b|(?:createElement|\bh)\(\s*["']button["']/g, message: RAW_CONTROL_GUIDANCE.button },
  { pattern: /<select\b|(?:createElement|\bh)\(\s*["']select["']/g, message: RAW_CONTROL_GUIDANCE.select },
  { pattern: /type=["']checkbox["']|type:\s*["']checkbox["']/g, message: RAW_CONTROL_GUIDANCE.checkbox },
  { pattern: /<svg\b|(?:createElement|\bh)\(\s*["']svg["']/g, message: RAW_CONTROL_GUIDANCE.svg },
  { pattern: /<textarea\b|(?:createElement|\bh)\(\s*["']textarea["']/g, message: RAW_CONTROL_GUIDANCE.textarea },
  { pattern: /<table\b|(?:createElement|\bh)\(\s*["']table["']/g, message: RAW_CONTROL_GUIDANCE.table },
];

/** An input opening, matched on the whole source because its `type` is often on a later line. */
const INPUT_OPEN = /<input\b|(?:createElement|\bh)\(\s*["']input["']/g;
const INPUT_TYPE = /\btype(?:=|:)\s*\{?\s*["']([a-z]+)["']/;
/** Checkboxes have their own rule; sliders, colour pickers, hidden fields and file pickers are out of scope. */
const INPUT_TYPES_SKIPPED = new Set(["checkbox", ...RAW_INPUT_TYPES_ALLOWED]);

/** The props of the input that starts at `start`: up to the end of the JSX tag or of the createElement props. */
const inputProps = (source: string, start: number) => {
  const rest = source.slice(start, start + 800);
  const end = rest.search(/\/>|\}\s*\)|\}\s*,\s*\n/);
  return end === -1 ? rest : rest.slice(0, end);
};

/**
 * The source files of every template, relative to the repo root. A template built from `src/` (scripts/build.mjs)
 * is measured on its sources, not on the generated Screen.jsx; scenario files are tests and are left out.
 */
export function listTemplateFiles(repoRoot: string): string[] {
  const catalog = path.join(repoRoot, TEMPLATE_CATALOG);
  if (!fs.existsSync(catalog)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(catalog, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(catalog, entry.name);
    const built = fs.existsSync(path.join(dir, "src"));
    const walk = (current: string) => {
      for (const child of fs.readdirSync(current, { withFileTypes: true })) {
        const abs = path.join(current, child.name);
        if (child.isDirectory()) {
          if (child.name !== "node_modules" && child.name !== "scripts") walk(abs);
          continue;
        }
        if (!/\.(jsx|tsx|js|ts)$/.test(child.name) || child.name.startsWith("scenarios.")) continue;
        if (built && current === dir && child.name === "Screen.jsx") continue;
        out.push(path.relative(repoRoot, abs).split(path.sep).join("/"));
      }
    };
    walk(dir);
  }
  return out.sort();
}

export const isTemplateFile = (repoRelative: string) => repoRelative.startsWith(`${TEMPLATE_CATALOG}/`);

/** The raw controls in one template source; `file` is repo-relative and comes back unchanged on each finding. */
export function scanTemplateSource(file: string, source: string): Finding[] {
  const lines = source.split("\n");
  const findings: Finding[] = [];
  lines.forEach((text, index) => {
    const allowed = isRawAllowed(lines, index);
    for (const { pattern, message } of RAW_CONTROLS) {
      for (const _ of text.matchAll(pattern)) {
        if (allowed) continue;
        findings.push({ file, line: index + 1, rule: TEMPLATE_RULE, message: `[ds/${TEMPLATE_RULE}] ${message}` });
      }
    }
  });
  for (const match of source.matchAll(INPUT_OPEN)) {
    const type = INPUT_TYPE.exec(inputProps(source, match.index ?? 0))?.[1];
    if (type && INPUT_TYPES_SKIPPED.has(type)) continue;
    const index = source.slice(0, match.index ?? 0).split("\n").length - 1;
    if (isRawAllowed(lines, index)) continue;
    findings.push({
      file,
      line: index + 1,
      rule: TEMPLATE_RULE,
      message: `[ds/${TEMPLATE_RULE}] ${RAW_CONTROL_GUIDANCE.input}`,
    });
  }
  // Dialogs are matched on the whole source: a call's message can start on the next line.
  for (const { pattern, message } of DIALOGS) {
    for (const match of source.matchAll(pattern)) {
      const index = source.slice(0, match.index ?? 0).split("\n").length - 1;
      if (isRawAllowed(lines, index)) continue;
      findings.push({
        file,
        line: index + 1,
        rule: TEMPLATE_DIALOG_RULE,
        message: `[ds/${TEMPLATE_DIALOG_RULE}] ${message}`,
      });
    }
  }
  return findings.sort((a, b) => a.line - b.line);
}
