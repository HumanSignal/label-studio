/**
 * FIT-2967 unsafe same-origin request scan, shared by the LSO and LSE guards.
 *
 * The CSRF fix landing in FIT-2968 requires every session-authenticated unsafe (POST/PUT/PATCH/
 * DELETE) request to carry the `X-Requested-With: XMLHttpRequest` header. `sameOriginFetch` and
 * the two API proxies are the only sanctioned way to get that header onto a same-origin write;
 * Django templates add it by hand.
 *
 * Each project scans only its own frontend sources and Django templates, from its own CI job, so
 * every configured root must be on disk: a missing root, or one with nothing to scan, is an error
 * rather than a silent pass.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { REQUESTED_WITH_HEADER } from "../../libs/core/src/lib/api-proxy/same-origin-fetch";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx"];

const EXCLUDED_DIR_SEGMENTS = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  "storybook-static",
  "__mocks__",
  "labelstudio-e2e", // Cypress E2E specs — not shipped app runtime code.
]);

function isExcludedTestFile(fileName: string): boolean {
  return (
    /\.(test|spec|cy|stories)\.(ts|tsx|js|jsx)$/.test(fileName) ||
    /\.d\.ts$/.test(fileName) ||
    fileName.endsWith(".stories.tsx") ||
    fileName.endsWith(".stories.ts")
  );
}

export interface ProjectScan {
  /** Absolute path of the project; every other path is relative to it. */
  projectRoot: string;
  /** Frontend source roots: .ts/.tsx/.js/.jsx outside tests, stories and build output. */
  sourceRoots: string[];
  /** Django template roots: every .html file. */
  templateRoots: string[];
  /** Paths never walked (gitignored, populated at build time). */
  skippedRoots?: string[];
}

export interface ScannedFile {
  absPath: string;
  /** Project-relative path with forward slashes. */
  path: string;
}

function walk(dir: string, skipped: Set<string>, matches: (fileName: string) => boolean, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (EXCLUDED_DIR_SEGMENTS.has(entry)) continue;

    const fullPath = join(dir, entry);
    if (skipped.has(fullPath)) continue;

    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      walk(fullPath, skipped, matches, out);
    } else if (stat.isFile() && matches(entry)) {
      out.push(fullPath);
    }
  }

  return out;
}

const isSource = (fileName: string) =>
  !isExcludedTestFile(fileName) && SOURCE_EXTENSIONS.some((ext) => fileName.endsWith(ext));
const isTemplate = (fileName: string) => fileName.endsWith(".html");

/**
 * Lists the files to scan, per root. Throws when a root is missing or holds nothing to scan: the
 * project's CI job checks out all of its roots, so either means the checkout no longer matches.
 */
export function collectFiles(scan: ProjectScan): { files: ScannedFile[]; perRoot: Record<string, number> } {
  const skipped = new Set((scan.skippedRoots ?? []).map((root) => join(scan.projectRoot, root)));
  const files: ScannedFile[] = [];
  const perRoot: Record<string, number> = {};
  const roots: [string, (fileName: string) => boolean][] = [
    ...scan.sourceRoots.map((root): [string, (fileName: string) => boolean] => [root, isSource]),
    ...scan.templateRoots.map((root): [string, (fileName: string) => boolean] => [root, isTemplate]),
  ];

  for (const [root, matches] of roots) {
    const absRoot = join(scan.projectRoot, root);
    if (!existsSync(absRoot)) {
      throw new Error(`${root} is not checked out under ${scan.projectRoot}: update the job's sparse checkout`);
    }
    const found = walk(absRoot, skipped, matches);
    if (found.length === 0) {
      throw new Error(`${root} has no files to scan under ${scan.projectRoot}: is the sparse checkout pattern right?`);
    }
    perRoot[root] = found.length;
    for (const absPath of found) {
      files.push({ absPath, path: relative(scan.projectRoot, absPath).split("\\").join("/") });
    }
  }

  return { files, perRoot };
}

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------
const UNSAFE_METHOD_PATTERN = "POST|PUT|PATCH|DELETE";
const IDENTIFIER = "[A-Za-z_$][\\w$]*";

// A raw `fetch(` / `window.fetch(` / `globalThis.fetch(` / `self.fetch(` call, not `sameOriginFetch(`
// / `embedFetch(` (case-sensitive: those have a capital "F", which this lowercase-only pattern never
// matches) and not some other object's `.fetch(` method.
const RAW_FETCH_CALL = /(?<![\w$.])(?:(?:window|globalThis|self)\s*\.\s*)?fetch\s*\(/g;
const SEND_BEACON_CALL = /\.sendBeacon\s*\(/g;
const XHR_OPEN_CALL = new RegExp(
  `\\.open\\s*\\(\\s*(?:["'\`](${UNSAFE_METHOD_PATTERN})["'\`]|(${IDENTIFIER}))\\s*,`,
  "gi",
);
const METHOD_LITERAL = new RegExp(`(?<![\\w$.])method\\s*:\\s*["'\`](${UNSAFE_METHOD_PATTERN})["'\`]`, "i");
const METHOD_IDENTIFIER = new RegExp(`(?<![\\w$.])method\\s*:\\s*(${IDENTIFIER})\\s*(?=[,}\\r\\n])`);
const METHOD_SHORTHAND = /(?<![\w$.:])method\s*(?=[,}\r\n])/;
const HEADERS_IDENTIFIER = new RegExp(`(?<![\\w$.])headers\\s*:\\s*(${IDENTIFIER})\\s*(?=[,}\\r\\n])`);
const HEADERS_SHORTHAND = /(?<![\w$.:])headers\s*(?=[,}\r\n])/;
const HAS_REQUESTED_WITH_HEADER = new RegExp(REQUESTED_WITH_HEADER, "i");
const XHR_TRAILING_WINDOW = 2000; // enough to reach the matching `.send(` in practice

export interface Violation {
  file: string;
  kind: "raw-fetch" | "send-beacon" | "xhr-open";
  snippet: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Given the index of an opening bracket in `content`, returns the substring up to (and including)
 * its matching closing bracket, respecting nested brackets and string literals. Used to scope
 * "does this call's arguments already carry the header" checks to the actual call / object,
 * instead of an arbitrary trailing character window (which can bleed into the NEXT unrelated call).
 */
function extractBalanced(content: string, openIndex: number, open: "(" | "{", close: ")" | "}"): string {
  let depth = 0;
  let inString: '"' | "'" | "`" | null = null;

  for (let i = openIndex; i < content.length; i++) {
    const ch = content[i];
    const prev = content[i - 1];

    if (inString) {
      if (ch === inString && prev !== "\\") inString = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch as '"' | "'" | "`";
      continue;
    }
    if (ch === open) depth++;
    if (ch === close) {
      depth--;
      if (depth === 0) return content.slice(openIndex, i + 1);
    }
  }

  // Unbalanced (shouldn't happen for valid source) — fall back to a generous slice.
  return content.slice(openIndex, openIndex + 2000);
}

/** Splits the inside of a balanced `( ... )` call into its top-level arguments. */
function splitTopLevelArgs(callText: string): string[] {
  const inner = callText.slice(1, -1);
  const args: string[] = [];
  let depth = 0;
  let inString: '"' | "'" | "`" | null = null;
  let current = "";

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    const prev = inner[i - 1];

    if (inString) {
      current += ch;
      if (ch === inString && prev !== "\\") inString = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch as '"' | "'" | "`";
      current += ch;
      continue;
    }
    if (ch === "(" || ch === "{" || ch === "[") depth++;
    if (ch === ")" || ch === "}" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      args.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());

  return args;
}

function lastMatch(regex: RegExp, text: string): RegExpExecArray | null {
  let last: RegExpExecArray | null = null;
  const global = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : `${regex.flags}g`);

  for (const match of text.matchAll(global)) {
    last = match as RegExpExecArray;
  }

  return last;
}

/**
 * Resolves `const|let|var NAME = "POST"` (nearest declaration above `precedingText`'s end) to the
 * unsafe method literal it holds, or null when it is not an obvious unsafe literal.
 */
function resolveUnsafeMethodVariable(name: string, precedingText: string): string | null {
  const declaration = new RegExp(
    `\\b(?:const|let|var)\\s+${escapeRegExp(name)}\\s*(?::[^=\\n]+)?=\\s*["'\`](${UNSAFE_METHOD_PATTERN})["'\`]`,
    "gi",
  );
  const match = lastMatch(declaration, precedingText);

  return match ? match[1].toUpperCase() : null;
}

/**
 * Resolves `const|let|var NAME = { ... }` (nearest declaration above `precedingText`'s end) to the
 * balanced object-literal text, or null when `NAME` is not declared as an object literal there.
 */
function resolveObjectLiteralVariable(name: string, precedingText: string): { text: string; start: number } | null {
  const declaration = new RegExp(`\\b(?:const|let|var)\\s+${escapeRegExp(name)}\\s*(?::[^=\\n]+)?=\\s*\\{`, "g");
  const match = lastMatch(declaration, precedingText);

  if (!match) return null;

  const openIndex = match.index + match[0].length - 1;

  return { text: extractBalanced(precedingText, openIndex, "{", "}"), start: match.index };
}

/**
 * Returns the unsafe method an init-object literal (`{ method: "POST" }`, `{ method }`,
 * `{ method: verb }`) resolves to, or null.
 */
function resolveUnsafeMethodFromInit(initText: string, precedingText: string): string | null {
  const literal = initText.match(METHOD_LITERAL);
  if (literal) return literal[1].toUpperCase();

  const identifier = initText.match(METHOD_IDENTIFIER);
  if (identifier) return resolveUnsafeMethodVariable(identifier[1], precedingText);

  if (METHOD_SHORTHAND.test(initText)) return resolveUnsafeMethodVariable("method", precedingText);

  return null;
}

/** True when the init-object text (or a `headers` variable it references) already carries the header. */
function initCarriesHeader(initText: string, precedingText: string): boolean {
  if (HAS_REQUESTED_WITH_HEADER.test(initText)) return true;

  const headersName = initText.match(HEADERS_IDENTIFIER)?.[1] ?? (HEADERS_SHORTHAND.test(initText) ? "headers" : null);
  if (!headersName) return false;

  const headersObject = resolveObjectLiteralVariable(headersName, precedingText);

  return headersObject !== null && HAS_REQUESTED_WITH_HEADER.test(headersObject.text);
}

interface FetchAnalysis {
  method: string | null;
  carriesHeader: boolean;
  shape: "inline-init" | "init-variable";
}

function analyzeFetchCall(content: string, callText: string, openParenIndex: number): FetchAnalysis | null {
  const precedingText = content.slice(0, openParenIndex);
  const args = splitTopLevelArgs(callText);
  const initArg = args[1];

  if (!initArg) return null;

  // `fetch(url, { ... })` — the init object is inline.
  if (initArg.startsWith("{")) {
    return {
      method: resolveUnsafeMethodFromInit(initArg, precedingText),
      carriesHeader: initCarriesHeader(initArg, precedingText),
      shape: "inline-init",
    };
  }

  // `fetch(url, init)` — resolve `const init = { ... }` declared above the call.
  if (new RegExp(`^${IDENTIFIER}$`).test(initArg)) {
    const initObject = resolveObjectLiteralVariable(initArg, precedingText);
    if (!initObject) return null;

    const beforeInit = precedingText.slice(0, initObject.start);

    return {
      method: resolveUnsafeMethodFromInit(initObject.text, beforeInit),
      carriesHeader: initCarriesHeader(initObject.text, beforeInit),
      shape: "init-variable",
    };
  }

  // `fetch(url, { ...spread })`, `fetch(url, buildInit())`, etc. are not resolvable without an AST.
  return null;
}

export function scanSource(content: string, repoRelative: string): Violation[] {
  const violations: Violation[] = [];

  if (new RegExp(SEND_BEACON_CALL.source).test(content)) {
    violations.push({ file: repoRelative, kind: "send-beacon", snippet: "navigator.sendBeacon(...)" });
  }

  for (const match of content.matchAll(RAW_FETCH_CALL)) {
    const openParenIndex = match.index! + match[0].length - 1;
    const callText = extractBalanced(content, openParenIndex, "(", ")");
    const analysis = analyzeFetchCall(content, callText, openParenIndex);

    if (analysis?.method && !analysis.carriesHeader) {
      violations.push({
        file: repoRelative,
        kind: "raw-fetch",
        snippet: `fetch(...) with method "${analysis.method}" (${analysis.shape}) and no ${REQUESTED_WITH_HEADER} header`,
      });
    }
  }

  for (const match of content.matchAll(XHR_OPEN_CALL)) {
    const literalMethod = match[1];
    const methodVariable = match[2];
    const method = literalMethod
      ? literalMethod.toUpperCase()
      : resolveUnsafeMethodVariable(methodVariable, content.slice(0, match.index!));

    if (!method) continue;

    // A raw XHR can't set headers as part of `.open(...)`; look for a subsequent
    // `setRequestHeader("X-Requested-With", ...)` before the request is sent.
    const trailingWindow = content.slice(match.index!, match.index! + XHR_TRAILING_WINDOW);
    const sendIndex = trailingWindow.search(/\.send\s*\(/);
    const scoped = sendIndex === -1 ? trailingWindow : trailingWindow.slice(0, sendIndex);

    if (!HAS_REQUESTED_WITH_HEADER.test(scoped)) {
      violations.push({
        file: repoRelative,
        kind: "xhr-open",
        snippet: `XMLHttpRequest.open("${method}", ...) with no ${REQUESTED_WITH_HEADER} setRequestHeader`,
      });
    }
  }

  return violations;
}

export function scanFile(absPath: string, repoRelative: string): Violation[] {
  return scanSource(readFileSync(absPath, "utf8"), repoRelative);
}

/** Violations in `files`, skipping the project-relative paths in `allowList`. */
export function findViolations(files: ScannedFile[], allowList: ReadonlySet<string>): Violation[] {
  return files.filter((file) => !allowList.has(file.path)).flatMap((file) => scanFile(file.absPath, file.path));
}

export function violationsMessage(violations: Violation[], project: string, allowListFile: string): string {
  const lines = violations.map((v) => `  [${v.kind}] ${project}/${v.file}: ${v.snippet}`).join("\n");
  return (
    `Found ${violations.length} unwrapped unsafe request(s). Route them through sameOriginFetch ` +
    "(services/lso/web/libs/core/src/lib/api-proxy/same-origin-fetch.ts) or, in a Django template, add " +
    `the "${REQUESTED_WITH_HEADER}: XMLHttpRequest" header. If the call is intentionally cross-origin or ` +
    `exempt, add it to ALLOW_LISTED_FILES in ${allowListFile} with a reason:\n${lines}`
  );
}
