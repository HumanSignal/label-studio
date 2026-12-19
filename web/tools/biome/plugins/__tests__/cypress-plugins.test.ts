import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBiomePlugins } from "../../../ds-check/biome";

const webRoot = resolve(import.meta.dir, "../../../..");

function lintCypressFixture(contents: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "cypress-lint-"));
  try {
    cpSync(join(webRoot, "tools/biome/plugins"), join(root, "tools/biome/plugins"), { recursive: true });
    cpSync(join(webRoot, "biome.json"), join(root, "biome.json"));
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".gitignore"), "node_modules/\n");
    symlinkSync(join(webRoot, "node_modules"), join(root, "node_modules"), "dir");

    const paths: string[] = [];
    for (const [relPath, code] of Object.entries(contents)) {
      const fullPath = join(root, relPath);
      mkdirSync(resolve(fullPath, ".."), { recursive: true });
      writeFileSync(fullPath, code);
      paths.push(relPath);
    }

    return runBiomePlugins(root, paths, "cypress");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("Cypress Biome plugin (cypress-tests.grit)", () => {
  test("reports every documented speed and stability hazard with its line", () => {
    const violations = [
      'describe("bad spec", { retries: { runMode: 2 } }, () => {', // 1: no-retries-override
      '  Cypress.on("window:before:load", () => {});', // 2: no-global-listener
      '  const externalImg = "https://htx-pub.s3.amazonaws.com/demo/sample.jpg";', // 3: no-external-media-url
      '  const placeholder = "https://placehold.co/400";', // 4: no-external-media-url
      "  const hugeTasks = Array.from({ length: 1000 }, (_, i) => ({ id: i }));", // 5: no-massive-seed
      "  beforeEach(() => {", // 6
      "    Prefill.projects([]);", // 7: no-setup-in-test
      "  });", // 8
      '  it("sleeps and seeds", () => {', // 9
      "    cy.setupTestData({});", // 10: no-setup-in-test
      "    cy.wait(500);", // 11: no-wait-ms
      "    cy.wait(TIMEOUT_MS + 1000, { log: false });", // 12: no-wait-ms
      "    cy.pause();", // 13: no-pause-debug
      "    cy.debug();", // 14: no-pause-debug
      "    return new Promise((resolve) => setTimeout(resolve, 250));", // 15: no-timed-promise
      "  });", // 16
      '  const inlineAudio = () => cy.request({ url: "/static/samples/game.wav", encoding: "base64" });', // 17: no-inlined-media
      "});", // 18
    ].join("\n");

    const findings = lintCypressFixture({ "e2e/violations.cy.ts": violations });
    expect(findings.map((f) => `${f.line} ${f.rule}`).sort()).toEqual(
      [
        "1 no-retries-override",
        "2 no-global-listener",
        "3 no-external-media-url",
        "4 no-external-media-url",
        "5 no-massive-seed",
        "7 no-setup-in-test",
        "10 no-setup-in-test",
        "11 no-wait-ms",
        "12 no-wait-ms",
        "13 no-pause-debug",
        "14 no-pause-debug",
        "15 no-timed-promise",
        "17 no-inlined-media",
      ].sort(),
    );
  });

  test("stays silent on valid Cypress idioms and non-Cypress files", () => {
    const allowed = [
      'describe("good spec", () => {',
      "  const tasks = Array.from({ length: 90 }, (_, i) => ({ id: i }));",
      '  const localImg = "/static/samples/sample.jpg";',
      '  const localLso = "/public/files/images/nick-owuor-unsplash.jpg";',
      "  before(() => {",
      "    Prefill.projects([]);",
      "    cy.setupTestData({});",
      "  });",
      "  beforeEach(() => {",
      '    cy.on("window:before:load", () => {});',
      "  });",
      '  it("waits on network aliases and mocks external URLs cleanly", () => {',
      '    cy.intercept("https://htx-pub.s3.amazonaws.com/demo/page.jpg", { fixture: "page.jpg" }).as("img");',
      '    cy.wait("@img", { timeout: 10000 });',
      '    cy.wait(["@img"]);',
      "    cy.wait(`@${'img'}`);",
      "  });",
      "});",
    ].join("\n");

    const findings = lintCypressFixture({
      "e2e/allowed.cy.ts": allowed,
      "src/app.ts": "cy.wait(500); Cypress.on('fail', () => {});",
    });
    expect(findings).toEqual([]);
  });
});
