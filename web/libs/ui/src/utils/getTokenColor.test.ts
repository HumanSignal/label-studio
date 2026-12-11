import { describe, expect, it, spyOn } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { getTokenColor } from "./getTokenColor";

const MISSING = "#ff00ff";

/** Every semantic colour token the CSS defines (not the primitive palette stops), without the `--color-` prefix. */
function cssColorTokens(): string[] {
  const css = fs.readFileSync(path.join(import.meta.dir, "../tokens/tokens.prefix.css"), "utf8");
  const root = css.slice(css.indexOf(":root"), css.indexOf("[data-color-scheme"));
  const semantic = /^(neutral|neutral-inverted|primary|negative|positive|warning|accent)-/;
  return [...new Set([...root.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]))].filter(
    // `-raw` tokens are CSS-only channel triples, not catalog colours
    (t) => semantic.test(t) && !t.endsWith("-raw"),
  );
}

describe("getTokenColor", () => {
  it("resolves a token whose leaf name contains a hyphen", () => {
    expect(getTokenColor("neutral-content-subtle", { theme: "light" })).not.toBe(MISSING);
    expect(getTokenColor("neutral-border-bold", { theme: "dark" })).not.toBe(MISSING);
  });

  it("resolves a nested token", () => {
    expect(getTokenColor("accent-blueberry-base", { theme: "light" })).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("resolves different values per theme", () => {
    expect(getTokenColor("neutral-content", { theme: "light" })).not.toBe(
      getTokenColor("neutral-content", { theme: "dark" }),
    );
  });

  it("resolves every semantic colour token defined in tokens.prefix.css", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const tokens = cssColorTokens();
      expect(tokens.length).toBeGreaterThan(100);
      const unresolved = tokens.flatMap((token) =>
        (["light", "dark"] as const)
          .filter((theme) => getTokenColor(token, { theme }) === MISSING)
          .map((theme) => `${token} (${theme})`),
      );
      expect(unresolved).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});
