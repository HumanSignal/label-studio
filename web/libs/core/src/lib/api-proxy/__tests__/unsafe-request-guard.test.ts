import { describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  type ProjectScan,
  collectFiles,
  findViolations,
  scanSource,
  violationsMessage,
} from "../../../../../../tools/unsafe-request-guard/scan";
import { REQUESTED_WITH_HEADER } from "../same-origin-fetch";

/**
 * FIT-2967 guard for LSO: every unsafe same-origin write in the LSO frontend and Django templates
 * carries the `X-Requested-With` header FIT-2968 will require. LSE runs its own guard over its own
 * code. Paths are relative to the LSO project, so the guard runs the same in the public repo.
 */

const LSO_ROOT = resolve(import.meta.dir, "../../../../../../..");

const LSO_SCAN: ProjectScan = {
  projectRoot: LSO_ROOT,
  sourceRoots: ["web/apps", "web/libs"],
  templateRoots: ["label_studio"],
};

// Project-relative paths that are intentionally exempt.
const ALLOW_LISTED_FILES = new Set<string>([
  // Anonymous, unauthenticated analytics beacon (no session cookie / write) — see FIT-2968 for the
  // planned explicit `/__lsa/` server-side exemption.
  "web/libs/core/src/lib/utils/analytics.ts",
  "label_studio/users/templates/users/new-ui/user_base.html",
  // The wrapper itself legitimately calls the raw global `fetch`.
  "web/libs/core/src/lib/api-proxy/same-origin-fetch.ts",
]);

describe("unsafe same-origin request guard (FIT-2967): LSO", () => {
  const { files, perRoot } = collectFiles(LSO_SCAN);

  it("scans every LSO source and template root", () => {
    expect(Object.keys(perRoot)).toEqual([...LSO_SCAN.sourceRoots, ...LSO_SCAN.templateRoots]);
    console.info(
      `[unsafe-request-guard] LSO: ${Object.entries(perRoot)
        .map(([root, count]) => `${root} (${count})`)
        .join(", ")}`,
    );
  });

  it("has no raw fetch/sendBeacon/XHR unsafe writes outside sameOriginFetch and the allow-list", () => {
    const violations = findViolations(files, ALLOW_LISTED_FILES);
    if (violations.length > 0) {
      throw new Error(violationsMessage(violations, "services/lso", "this test"));
    }
  });

  it("keeps the allow-list to files that exist", () => {
    expect([...ALLOW_LISTED_FILES].filter((path) => !existsSync(join(LSO_ROOT, path)))).toEqual([]);
  });
});

describe("unsafe same-origin request guard — detector", () => {
  const FILE = "fixture.ts";
  const HEADER = `"${REQUESTED_WITH_HEADER}": "XMLHttpRequest"`;

  it("flags an inline literal unsafe method without the header", () => {
    const src = `await fetch("/api/x", { method: "POST", body });`;

    expect(scanSource(src, FILE).map((v) => v.kind)).toEqual(["raw-fetch"]);
  });

  it.each(["window", "globalThis", "self"])("flags %s.fetch(...) the same as a bare fetch(...)", (host) => {
    const src = `await ${host}.fetch("/api/x", { method: "DELETE" });`;

    expect(scanSource(src, FILE).map((v) => v.kind)).toEqual(["raw-fetch"]);
  });

  it("does not flag a safe method, an inline header, or the sameOriginFetch wrapper", () => {
    const src = [
      `await fetch("/api/x", { method: "GET" });`,
      `await fetch("/api/x", { method: "POST", headers: { ${HEADER} } });`,
      `await sameOriginFetch("/api/x", { method: "POST" });`,
      `await embedFetch("/api/x", { method: "POST" });`,
      `await store.fetch("/api/x", { method: "POST" });`,
      `await fetch("/api/x");`,
    ].join("\n");

    expect(scanSource(src, FILE)).toEqual([]);
  });

  it("resolves `method: verb` and shorthand `{ method }` to a declared unsafe literal", () => {
    const viaIdentifier = `const verb = "PUT";\nawait fetch("/api/x", { method: verb });`;
    const viaShorthand = `const method = 'patch';\nawait fetch("/api/x", { method, body });`;
    const safeIdentifier = `const verb = "GET";\nawait fetch("/api/x", { method: verb });`;

    expect(scanSource(viaIdentifier, FILE).map((v) => v.snippet)).toEqual([
      `fetch(...) with method "PUT" (inline-init) and no ${REQUESTED_WITH_HEADER} header`,
    ]);
    expect(scanSource(viaShorthand, FILE).map((v) => v.kind)).toEqual(["raw-fetch"]);
    expect(scanSource(safeIdentifier, FILE)).toEqual([]);
  });

  it("resolves `fetch(url, init)` to an init object declared above the call", () => {
    const flagged = [
      "const options = {",
      '  method: "POST",',
      '  headers: { "Content-Type": "application/json" },',
      "  body: JSON.stringify(body),",
      "};",
      "const response = await fetch(`/api/projects/${project}/members/${user}/pauses`, options);",
    ].join("\n");
    const withHeader = flagged.replace(
      '"Content-Type": "application/json"',
      `"Content-Type": "application/json", ${HEADER}`,
    );
    const safe = flagged.replace('method: "POST"', 'method: "GET"');

    expect(scanSource(flagged, FILE).map((v) => v.snippet)).toEqual([
      `fetch(...) with method "POST" (init-variable) and no ${REQUESTED_WITH_HEADER} header`,
    ]);
    expect(scanSource(withHeader, FILE)).toEqual([]);
    expect(scanSource(safe, FILE)).toEqual([]);
  });

  it("resolves a `headers` variable referenced from the init object when checking for the header", () => {
    const covered = [
      `const headers = { "Content-Type": "application/json", ${HEADER} };`,
      `await fetch("/api/x", { method: "POST", headers });`,
    ].join("\n");
    const uncovered = [
      `const headers = { "Content-Type": "application/json" };`,
      `const init = { method: "POST", headers: headers };`,
      `await fetch("/api/x", init);`,
    ].join("\n");

    expect(scanSource(covered, FILE)).toEqual([]);
    expect(scanSource(uncovered, FILE).map((v) => v.kind)).toEqual(["raw-fetch"]);
  });

  it("uses the nearest declaration above the call, not an earlier one", () => {
    const src = [
      `const init = { method: "POST" };`,
      `await sameOriginFetch("/api/a", init);`,
      `const init2 = { method: "GET" };`,
      `await fetch("/api/b", init2);`,
    ].join("\n");

    expect(scanSource(src, FILE)).toEqual([]);
  });

  it("does not flag shapes it cannot resolve (parameters, member access, spreads)", () => {
    const src = [
      `function go(init: RequestInit) { return fetch("/api/x", init); }`,
      `await fetch("/api/x", { method: opts.method });`,
      `await fetch("/api/x", { ...base, body });`,
      `await fetch("/api/x", buildInit());`,
    ].join("\n");

    expect(scanSource(src, FILE)).toEqual([]);
  });

  it("flags navigator.sendBeacon unconditionally (it cannot carry the header)", () => {
    expect(scanSource("navigator.sendBeacon(url, blob);", FILE).map((v) => v.kind)).toEqual(["send-beacon"]);
  });

  it("flags XHR unsafe open() via literal or declared variable unless setRequestHeader adds the header", () => {
    const literal = `xhr.open("POST", url, true);\nxhr.send(body);`;
    const variable = `const verb = "DELETE";\nxhr.open(verb, url);\nxhr.send();`;
    const covered = `xhr.open("POST", url, true);\nxhr.setRequestHeader("${REQUESTED_WITH_HEADER}", "XMLHttpRequest");\nxhr.send(body);`;
    const safe = `xhr.open("GET", url);\nxhr.send();`;

    expect(scanSource(literal, FILE).map((v) => v.kind)).toEqual(["xhr-open"]);
    expect(scanSource(variable, FILE).map((v) => v.snippet)).toEqual([
      `XMLHttpRequest.open("DELETE", ...) with no ${REQUESTED_WITH_HEADER} setRequestHeader`,
    ]);
    expect(scanSource(covered, FILE)).toEqual([]);
    expect(scanSource(safe, FILE)).toEqual([]);
  });
});
