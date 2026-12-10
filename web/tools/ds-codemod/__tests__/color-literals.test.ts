import { describe, expect, test } from "bun:test";
import { literalsToTokens, stableTokens } from "../color-literals";

const tokens = stableTokens(`
:root {
  --color-grape-500: rgb(97 122 218);
  --color-persimmon-400: rgb(255 117 87);
  --color-plum-400: rgb(227 123 211);
  --color-sand-000: rgb(253 253 252);
  --color-sand-800: rgb(38 37 34);
  --color-kale-500: rgb(52 152 141);
  --color-primary-content-subtle: var(--color-grape-500);
  --color-primary-icon: var(--color-grape-500);
  --color-primary-border-subtle: var(--color-grape-500);
  --color-neutral-background: var(--color-sand-000);
  --color-positive-surface-hover: var(--color-kale-500);
  --color-positive-content-subtle: var(--color-kale-500);
  --color-positive-icon: var(--color-kale-500);
  --color-accent-persimmon-base: var(--color-persimmon-400);
  --color-accent-plum-base: var(--color-plum-400);
  --color-neutral-shadow-raw: 18 17 13;
}
[data-color-scheme="dark"] {
  --color-primary-icon: var(--color-sand-000);
  --color-primary-border-subtle: var(--color-sand-800);
  --color-neutral-background: var(--color-sand-800);
}
`);
const css = (source: string) => literalsToTokens(source, tokens, "a.module.css");
const tsx = (source: string) => literalsToTokens(source, tokens, "a.tsx");

describe("stableTokens", () => {
  test("keeps the tokens with one value in both schemes, by kind", () => {
    expect(tokens.get("#617ada")).toEqual({ content: ["--color-primary-content-subtle"] });
    expect(tokens.get("#ff7557")).toEqual({ gradient: ["--color-accent-persimmon-base"] });
    expect(tokens.has("#fdfdfc")).toBe(false);
  });
});

describe("literalsToTokens in stylesheets", () => {
  test("rewrites a literal onto the only token of the property's kind", () => {
    expect(css(".a { color: #617ADA; background: #34988d; }")).toEqual({
      source: ".a { color: var(--color-primary-content-subtle); background: var(--color-positive-surface-hover); }",
      count: 2,
    });
  });

  test("rewrites gradient stops onto the accent base, across lines", () => {
    expect(css(".a {\n  background: linear-gradient(109deg, #ff7557 0%,\n    #e37bd3 100%) text;\n}").source).toBe(
      ".a {\n  background: linear-gradient(109deg, var(--color-accent-persimmon-base) 0%,\n    var(--color-accent-plum-base) 100%) text;\n}",
    );
  });

  test("leaves a literal whose token changes in dark, has a rival of its kind, or has no token", () => {
    const source = ".a { background: #fdfdfc; border: 1px solid #617ada; color: #34988d; outline-color: #123456; }";
    expect(css(source)).toEqual({ source, count: 0 });
  });

  test("leaves token definitions, fallbacks, other functions, comments and unrelated properties", () => {
    const source = [
      ".a { --local: #617ada; color: var(--x, #617ada); background: darken(#34988d, 10%); }",
      "/* color: #617ada; */ .b { box-shadow: 0 0 0 1px #617ada; background: url(#617ada); fill: #617ada; }",
    ].join("\n");
    expect(css(source)).toEqual({ source, count: 0 });
  });
});

describe("literalsToTokens in source files", () => {
  test("rewrites Tailwind arbitrary colours, keeping variants", () => {
    expect(tsx(`<a className="hover:text-[#617ADA] bg-gradient-to-r from-[#FF7557] to-[#E37BD3] to-[60%]" />`)).toEqual(
      {
        source: `<a className="hover:text-primary-content-subtle bg-gradient-to-r from-accent-persimmon-base to-accent-plum-base to-[60%]" />`,
        count: 3,
      },
    );
  });

  test("rewrites the stops of a gradient in a string", () => {
    expect(tsx(`const s = { background: "linear-gradient(109deg, #FF7557 0%, #E37BD3 100%) text" };`).source).toBe(
      `const s = { background: "linear-gradient(109deg, var(--color-accent-persimmon-base) 0%, var(--color-accent-plum-base) 100%) text" };`,
    );
  });

  test("leaves data, canvas calls, inline colours, opacity modifiers and comments", () => {
    const source = [
      `const colors = ["#FF7557", "#617ADA"];`,
      `<Rect fill={chroma("#617ADA").alpha(0.1).css()} stroke="#617ADA" />`,
      `<Icon style={{ color: "#617ADA" }} className="bg-[#ff7557]/50 text-[#fdfdfc]" />`,
      `// linear-gradient("#FF7557")`,
    ].join("\n");
    expect(tsx(source)).toEqual({ source, count: 0 });
  });
});
