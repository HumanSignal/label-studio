// Run under Bun so package aliases, tsconfig paths and extension resolution match bun test.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

const sourceFile = /\.[cm]?[jt]sx?$/;
const moduleCalls = new Set([
  "import",
  "require",
  "require.resolve",
  "require.resolveWeak",
  "jest.mock",
  "jest.doMock",
  "mockModule",
  "mock.module",
  "requireActual",
  "jest.requireActual",
]);
const opaqueCalls = new Set([
  "Bun.file",
  "Bun.spawn",
  "Bun.spawnSync",
  "import.meta.glob",
  "import.meta.resolve",
  "Bun.resolveSync",
]);

// Follow importers, including re-exports, lazy imports, requires and the actual modules
// loaded by partial mocks. A filesystem reader or computed import can see changes that
// aren't in this graph. Keep all tests that reach it, even through a shared helper.
function dependencyGraph(tests: string[]) {
  const consumers = new Map<string, Set<string>>();
  const opaque = new Set<string>();
  const modules = new Set([...tests, "test/bun/preload.ts"]);
  for (const file of modules) {
    if (!sourceFile.test(file)) continue;
    const text = readFileSync(file, "utf8");
    const kind = /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.TSX;
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, kind);
    if ((tree as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics.length) {
      throw new Error("Cannot parse " + file);
    }
    const folder = dirname(resolve(file));
    function addDependency(dependency: string) {
      const importers = consumers.get(dependency) ?? new Set<string>();
      importers.add(file);
      consumers.set(dependency, importers);
      modules.add(dependency);
    }
    function link(specifier: string) {
      if (/^(node:)?(fs(\/promises)?|child_process|module)$/.test(specifier)) opaque.add(file);
      const name = specifier.split("?")[0];
      if (!name || name.startsWith("node:") || name.startsWith("bun:")) return;
      let dependency: string;
      try {
        dependency = relative(process.cwd(), Bun.resolveSync(name, folder));
      } catch {
        opaque.add(file);
        return;
      }
      if (dependency.startsWith("../") || dependency.includes("node_modules/")) return;
      addDependency(dependency);
    }
    // A literal, module-relative stylesheet has exactly one input. Never
    // interpret a computed path, a directory or an external path as a local file.
    function linkStylesheet(argument: ts.Expression | undefined) {
      if (
        !argument ||
        !ts.isBinaryExpression(argument) ||
        argument.operatorToken.kind !== ts.SyntaxKind.PlusToken ||
        argument.left.getText(tree) !== "import.meta.dir" ||
        !ts.isStringLiteralLike(argument.right)
      )
        return false;
      const suffix = argument.right.text;
      if (!/^\/[a-zA-Z0-9_./-]+\.css$/.test(suffix)) return false;
      const path = relative(process.cwd(), resolve(folder + suffix));
      if (path.startsWith("../") || !statSync(path).isFile()) return false;
      addDependency(path);
      return true;
    }
    function visit(node: ts.Node) {
      if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) {
        link(node.moduleSpecifier.text);
      } else if (
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        link(node.moduleSpecifier.text);
      } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        const target = node.moduleReference.expression;
        if (ts.isStringLiteral(target)) link(target.text);
      } else if (ts.isCallExpression(node)) {
        const fn = node.expression.getText(tree).replace(/\s+/g, "");
        // A Bun preload registers replacements before any app imports. The
        // registration does not evaluate the original module. Still visit
        // the factory body (including requireActual) and every real importer.
        const registration = fn === "mock.module" && file.startsWith("test/bun/") && node.arguments.length === 2;
        if (moduleCalls.has(fn) && !registration) {
          const target = node.arguments[0];
          if (target && ts.isStringLiteralLike(target)) link(target.text);
          else opaque.add(file);
        } else if (opaqueCalls.has(fn) && !(fn === "Bun.file" && linkStylesheet(node.arguments[0]))) {
          opaque.add(file);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return { consumers, opaque, modules };
}

function selectTests(tests: string[], changed: string[]) {
  const { consumers, opaque, modules } = dependencyGraph(tests);
  function dependents(inputs: Iterable<string>) {
    const files = new Set(inputs);
    // Set iteration visits additions and terminates even for cyclic imports.
    for (const file of files) {
      for (const importer of consumers.get(file) ?? []) files.add(importer);
    }
    return files;
  }
  // An unreachable new source may be a dynamically discovered entry. Never infer "no tests".
  const unknown = changed.find((file) => !modules.has(file));
  if (unknown) return { reason: "no known dependency for " + unknown };
  const impacted = dependents(changed);
  if (impacted.has("test/bun/preload.ts")) return { reason: "shared test preload changed" };
  const direct = tests.filter((file) => impacted.has(file));
  if (!direct.length) return { reason: "no affected test found" };
  const selected = dependents([...impacted, ...opaque]);
  return {
    files: tests.filter((file) => selected.has(file)).sort(),
    direct: direct.length,
    appOnly: [...impacted].every((file) => file.startsWith("apps/")),
  };
}

function plan(tests: string[], base: string) {
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Expected a base commit SHA");
  const prefix = execFileSync("git", ["rev-parse", "--show-prefix"], { encoding: "utf8" }).trim();
  const paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base + "...HEAD"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const changed: string[] = [];
  for (const path of paths) {
    if (!path.startsWith(prefix)) {
      // Python code outside the workspace has no JS import edges. Tests scanning
      // backend files are retained by the filesystem rule below.
      if (/\.py$/.test(path) && !path.includes("/web/")) continue;
      // Generated SDK previews are outside both frontend sparse checkouts.
      if (path.startsWith("libs/lso-client-generator/fern/.preview/fern-python-sdk/")) continue;
      return { reason: "change outside the workspace: " + path };
    }
    const file = path.slice(prefix.length);
    if (
      !/^(apps|libs)\/[^/]+\/src\//.test(file) ||
      (!sourceFile.test(file) && !file.endsWith(".css")) ||
      file.endsWith(".d.ts") ||
      !existsSync(file)
    ) {
      return { reason: "global, asset or removed input: " + file };
    }
    changed.push(file);
  }
  if (!changed.length) return { reason: "no local changes" };
  return selectTests(tests, changed);
}

if (import.meta.main) {
  console.log(JSON.stringify(plan(await Bun.stdin.json(), Bun.argv[2])));
}
