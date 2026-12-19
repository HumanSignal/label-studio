import { afterEach, describe, expect, it } from "bun:test";
import { DataLiteralError, readDataLiteral } from "./dataLiteral";

const read = (source: string) => readDataLiteral(source, 0).value;

describe("readDataLiteral accepts plain data literals", () => {
  const cases: Array<[string, string, unknown]> = [
    ["empty object", "{}", {}],
    ["empty array", "[]", []],
    [
      "identifier, string and numeric keys",
      `{ a: 1, "b-c": 2, 'd': 3, 4: 5, 1.5: 6 }`,
      { a: 1, "b-c": 2, d: 3, 4: 5, "1.5": 6 },
    ],
    ["$ and _ in identifier keys", "{ $a_1: true }", { $a_1: true }],
    ["keywords", "[true, false, null, undefined]", [true, false, null, undefined]],
    ["double, single and template strings", "[\"a\", 'b', `c`]", ["a", "b", "c"]],
    ["quotes inside strings", `["it's", 'say "hi"', \`both ' "\`]`, ["it's", 'say "hi"', `both ' "`]],
    [
      "escapes",
      String.raw`["\n\t\r\b\f\v\0", "\x41\u0042\u{43}\u{1F600}", "\\\"\'\/"]`,
      ["\n\t\r\b\f\v\0", "ABC\u{1F600}", "\\\"'/"],
    ],
    ["line continuation", '"a\\\nb"', "ab"],
    ["multi-line template", "`a\nb`", "a\nb"],
    [
      "numbers",
      "[0, 12, 1.5, .5, 5., 1e3, -1.5e1, +2, 0x1F, 0o17, 0b101, - 3]",
      [0, 12, 1.5, 0.5, 5, 1000, -15, 2, 31, 15, 5, -3],
    ],
    ["trailing commas", "{ a: [1, 2,], b: { c: 1, }, }", { a: [1, 2], b: { c: 1 } }],
    [
      "line and block comments anywhere",
      `/* lead */ { // after brace
        a /* before colon */ : /* before value */ "x", // after value
        /* before key */ b: [ /* in array */ 1 /* after item */ ],
      } // tail`,
      { a: "x", b: [1] },
    ],
    ["comments containing quotes and braces", `{ /* don't { */ a: 1 // it's }\n }`, { a: 1 }],
    ["nested objects and arrays", `{ a: [{ b: { c: ["d"] } }] }`, { a: [{ b: { c: ["d"] } }] }],
  ];

  it.each(cases)("%s", (_label, source, expected) => {
    expect(read(source)).toEqual(expected);
  });

  it("returns objects with the normal prototype", () => {
    const value = read("{ a: 1 }") as object;
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  });

  it("ends just past the closing brace and ignores what follows", () => {
    const source = `const X = { a: "}" } ; rest()`;
    const start = source.indexOf("{");
    const { value, end } = readDataLiteral(source, start);
    expect(value).toEqual({ a: "}" });
    expect(source.slice(0, end)).toBe(`const X = { a: "}" }`);
  });

  it("accepts nesting up to 32 levels", () => {
    expect(() => read(`${"[".repeat(33)}${"]".repeat(33)}`)).not.toThrow();
  });
});

describe("readDataLiteral rejects anything that is not plain data", () => {
  const probeHost = globalThis as { __dataLiteralProbe?: unknown };

  afterEach(() => {
    delete probeHost.__dataLiteralProbe;
  });

  const cases: Array<[string, string]> = [
    ["computed key", "{ [globalThis.__dataLiteralProbe = 1]: 1 }"],
    ["object spread", "{ ...other }"],
    ["array spread", "[...other]"],
    ["shorthand property", "{ a }"],
    ["method", "{ a() { return 1; } }"],
    ["getter", "{ get a() { return 1; } }"],
    ["setter", "{ set a(v) {} }"],
    ["call", "{ a: fetch('/x') }"],
    ["identifier value", "{ a: window }"],
    ["NaN", "{ a: NaN }"],
    ["Infinity", "{ a: Infinity }"],
    ["string concatenation", `{ a: "a" + "b" }`],
    ["template substitution", "{ a: `${globalThis.__dataLiteralProbe = 1}` }"],
    ["arrow function", "{ a: () => 1 }"],
    ["IIFE", "{ a: (function () { return 1; })() }"],
    ["array hole", "[1, , 2]"],
    ["leading array hole", "[, 1]"],
    ["legacy octal escape", String.raw`{ a: "\1" }`],
    ["octal after \\0", String.raw`{ a: "\01" }`],
    ["bad \\x escape", String.raw`{ a: "\x4" }`],
    ["bad \\u escape", String.raw`{ a: "\u12" }`],
    ["out-of-range \\u{} escape", String.raw`{ a: "\u{110000}" }`],
    ["raw line break in a quoted string", '{ a: "x\ny" }'],
    ["__proto__ key", "{ __proto__: { polluted: true } }"],
    ["quoted __proto__ key", `{ "__proto__": { polluted: true } }`],
    ["depth 33", `${"[".repeat(34)}${"]".repeat(34)}`],
    ["unterminated string", `{ a: "x }`],
    ["unterminated object", "{ a: 1"],
    ["unterminated comment", "{ /* a: 1 }"],
    ["missing comma", "{ a: 1 b: 2 }"],
    ["JSX", "{ a: <div /> }"],
    ["regular expression", "{ a: /x/ }"],
    ["number followed by identifier", "{ a: 1abc }"],
  ];

  it.each(cases)("%s", (_label, source) => {
    expect(() => read(source)).toThrow(DataLiteralError);
    expect(probeHost.__dataLiteralProbe).toBeUndefined();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });
});
