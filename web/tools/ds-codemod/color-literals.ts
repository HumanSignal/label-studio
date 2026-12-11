/**
 * Rewrites a colour literal into a semantic token only when nothing can render differently: the token has the
 * literal's value in the light and in the dark scheme, and it is the only such token of the kind the place asks for
 * (content for `color`, surface for `background`, border for `border`, an accent base for a gradient stop).
 */
import type { Rewrite } from "./token-values";

type Kind = "content" | "surface" | "border" | "gradient";

const KIND_OF_TOKEN: [Kind, RegExp][] = [
  ["gradient", /^--color-accent-[a-z]+-base$/],
  ["content", /^--color-(?!accent-)[\w-]*-(?:content|icon)(?:-[a-z]+)*$/],
  ["surface", /^--color-(?!accent-)[\w-]*-(?:surface|background)(?:-[a-z]+)*$/],
  ["border", /^--color-(?!accent-)[\w-]*-border(?:-[a-z]+)*$/],
];
const KIND_OF_PROPERTY: [Kind, RegExp][] = [
  ["content", /^color$/],
  ["surface", /^background(?:-color)?$/],
  [
    "border",
    /^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?)$/,
  ],
];
const KIND_OF_UTILITY: Record<string, Kind> = {
  text: "content",
  bg: "surface",
  border: "border",
  from: "gradient",
  via: "gradient",
  to: "gradient",
};

/** `#rrggbb` → the tokens of each kind that hold that value in both schemes. */
export type StableTokens = Map<string, Partial<Record<Kind, string[]>>>;

const DECLARATION = /(--color-[\w-]+)\s*:\s*([^;]+);/g;
const DARK_SCHEME = '[data-color-scheme="dark"]';

function hexOf(value: string, defs: Map<string, string>, depth = 0): string | undefined {
  const text = value.trim();
  const reference = /^var\(\s*(--[\w-]+)\s*\)$/.exec(text);
  if (reference) {
    const next = defs.get(reference[1]);
    return next === undefined || depth > 8 ? undefined : hexOf(next, defs, depth + 1);
  }
  const rgb = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/.exec(text);
  if (rgb)
    return `#${rgb
      .slice(1)
      .map((n) => Number(n).toString(16).padStart(2, "0"))
      .join("")}`;
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  return hex ? `#${hex[1].toLowerCase()}` : undefined;
}

export function stableTokens(tokensCss: string): StableTokens {
  const darkStart = tokensCss.indexOf(DARK_SCHEME);
  if (darkStart < 0) throw new Error("tokens stylesheet has no dark scheme block");
  const darkEnd = tokensCss.indexOf("\n}", darkStart);
  const light = new Map([...tokensCss.slice(0, darkStart).matchAll(DECLARATION)].map((m) => [m[1], m[2]]));
  const dark = new Map([
    ...light,
    ...[...tokensCss.slice(darkStart, darkEnd).matchAll(DECLARATION)].map((m) => [m[1], m[2]] as const),
  ]);
  const out: StableTokens = new Map();
  for (const [name, value] of light) {
    const kind = KIND_OF_TOKEN.find(([, pattern]) => pattern.test(name))?.[0];
    const hex = hexOf(value, light);
    if (!kind || !hex || hex !== hexOf(dark.get(name) ?? value, dark)) continue;
    const kinds = out.get(hex) ?? {};
    kinds[kind] = [...(kinds[kind] ?? []), name];
    out.set(hex, kinds);
  }
  return out;
}

const HEX = /(?<![&\w])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const normalHex = (hex: string) =>
  (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex).toLowerCase();

function tokenFor(hex: string, kind: Kind | undefined, tokens: StableTokens): string | undefined {
  const candidates = kind ? tokens.get(normalHex(hex))?.[kind] : undefined;
  return candidates?.length === 1 ? candidates[0] : undefined;
}

/** The functions still open at the end of `text`, innermost last. */
function openFunctions(text: string): string[] {
  const stack: string[] = [];
  for (const match of text.matchAll(/([\w-]*)\(|\)/g)) {
    if (match[0] === ")") stack.pop();
    else stack.push(match[1]);
  }
  return stack;
}

/** A hex inside a gradient is a stop; inside any other function (var, darken, color-mix) it is left alone. */
function kindInValue(valueBefore: string, property: string | undefined): Kind | undefined {
  const open = openFunctions(valueBefore);
  if (open.length) return open.every((name) => name.endsWith("-gradient")) ? "gradient" : undefined;
  return property ? KIND_OF_PROPERTY.find(([, pattern]) => pattern.test(property))?.[0] : undefined;
}

const blank = (text: string) => text.replace(/[^\n]/g, " ");

function stylesheet(source: string, tokens: StableTokens): Rewrite {
  const masked = source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/url\([^)]*\)/g, blank);
  let count = 0;
  let out = "";
  let last = 0;
  for (const match of masked.matchAll(HEX)) {
    const at = match.index ?? 0;
    const start = Math.max(masked.lastIndexOf(";", at), masked.lastIndexOf("{", at), masked.lastIndexOf("}", at)) + 1;
    const declaration = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(masked.slice(start, at));
    if (!declaration || declaration[1].startsWith("--")) continue;
    const token = tokenFor(match[0], kindInValue(declaration[2], declaration[1]), tokens);
    if (!token) continue;
    out += `${source.slice(last, at)}var(${token})`;
    last = at + match[0].length;
    count += 1;
  }
  return { source: out + source.slice(last), count };
}

const ARBITRARY_COLOR = /(?<![\w-])(text|bg|border|from|via|to)-\[(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3}))\](?![\w/-])/g;
const isComment = (line: string) => /^\s*(?:\/\/|\*|\/\*)/.test(line);

/** In source files: Tailwind arbitrary colours, and the stops of a gradient written in a string. */
function script(source: string, tokens: StableTokens): Rewrite {
  let count = 0;
  const lines = source.split("\n").map((line) => {
    if (isComment(line)) return line;
    const classes = line.replace(ARBITRARY_COLOR, (whole, utility: string, hex: string) => {
      const token = tokenFor(hex, KIND_OF_UTILITY[utility], tokens);
      if (!token) return whole;
      count += 1;
      return `${utility}-${token.replace(/^--color-/, "")}`;
    });
    return classes.replace(HEX, (hex, at: number) => {
      if (classes[at - 1] === "[") return hex;
      const quote = Math.max(classes.lastIndexOf('"', at), classes.lastIndexOf("'", at), classes.lastIndexOf("`", at));
      if (quote < 0 || kindInValue(classes.slice(quote + 1, at), undefined) !== "gradient") return hex;
      const token = tokenFor(hex, "gradient", tokens);
      if (!token) return hex;
      count += 1;
      return `var(${token})`;
    });
  });
  return { source: lines.join("\n"), count };
}

export function literalsToTokens(source: string, tokens: StableTokens, fileName = "file.css"): Rewrite {
  return /\.s?css$/.test(fileName) ? stylesheet(source, tokens) : script(source, tokens);
}
