const MAX_DEPTH = 32;

const NUMBER = /(?:0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![\w$])/y;
const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const KEYWORDS: Record<string, unknown> = { true: true, false: false, null: null, undefined: undefined };
const WHITESPACE = new Set([" ", "\t", "\n", "\r", "\f", "\v", "\u00a0", "\ufeff", "\u2028", "\u2029"]);

export class DataLiteralError extends Error {}

/**
 * Reads one JavaScript data literal (object, array, string, number, boolean, null, undefined) that starts
 * at `start` in `source`, and returns its value and the offset just past it.
 *
 * The source is never evaluated: anything other than plain data (identifiers, calls, operators, computed
 * keys, spreads, accessors, template substitutions, `__proto__` keys) throws `DataLiteralError`.
 */
export function readDataLiteral(source: string, start: number): { value: unknown; end: number } {
  let i = start;

  const fail = (what: string): never => {
    throw new DataLiteralError(`${what} at offset ${i}`);
  };

  const skipTrivia = () => {
    for (;;) {
      const ch = source[i];
      if (WHITESPACE.has(ch)) {
        i++;
      } else if (ch === "/" && source[i + 1] === "/") {
        while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i++;
      } else if (ch === "/" && source[i + 1] === "*") {
        const close = source.indexOf("*/", i + 2);
        if (close < 0) fail("Unterminated comment");
        i = close + 2;
      } else {
        return;
      }
    }
  };

  const readEscape = (): string => {
    const ch = source[i++];
    switch (ch) {
      case "n":
        return "\n";
      case "t":
        return "\t";
      case "r":
        return "\r";
      case "b":
        return "\b";
      case "f":
        return "\f";
      case "v":
        return "\v";
      case "0":
        if (/[0-9]/.test(source[i] ?? "")) fail("Octal escape");
        return "\0";
      case "x": {
        const hex = source.slice(i, i + 2);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) fail("Bad \\x escape");
        i += 2;
        return String.fromCharCode(Number.parseInt(hex, 16));
      }
      case "u": {
        if (source[i] === "{") {
          const close = source.indexOf("}", i);
          const hex = close < 0 ? "" : source.slice(i + 1, close);
          if (!/^[0-9a-fA-F]{1,6}$/.test(hex) || Number.parseInt(hex, 16) > 0x10ffff) fail("Bad \\u{} escape");
          i = close + 1;
          return String.fromCodePoint(Number.parseInt(hex, 16));
        }
        const hex = source.slice(i, i + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Bad \\u escape");
        i += 4;
        return String.fromCharCode(Number.parseInt(hex, 16));
      }
      case "\r":
        if (source[i] === "\n") i++;
        return "";
      case "\n":
      case "\u2028":
      case "\u2029":
        return "";
      case undefined:
        return fail("Unterminated string");
      default:
        if (/[1-9]/.test(ch)) fail("Octal escape");
        return ch;
    }
  };

  const readString = (): string => {
    const quote = source[i++];
    let out = "";
    for (;;) {
      const ch = source[i++];
      if (ch === undefined) fail("Unterminated string");
      if (ch === quote) return out;
      if (ch === "\\") {
        out += readEscape();
      } else if (quote === "`" && ch === "$" && source[i] === "{") {
        fail("Template substitution");
      } else if (quote !== "`" && (ch === "\n" || ch === "\r")) {
        fail("Line break in string");
      } else if (quote === "`" && ch === "\r") {
        if (source[i] === "\n") i++;
        out += "\n";
      } else {
        out += ch;
      }
    }
  };

  const readNumber = (): number => {
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(source);
    if (!match) return fail("Unexpected token");
    i = NUMBER.lastIndex;
    return Number(match[0]);
  };

  const readKey = (): string => {
    const ch = source[i];
    if (ch === '"' || ch === "'") return readString();
    if (/[0-9.]/.test(ch ?? "")) return String(readNumber());
    IDENTIFIER.lastIndex = i;
    const match = IDENTIFIER.exec(source);
    if (!match) return fail("Unexpected property key");
    i = IDENTIFIER.lastIndex;
    return match[0];
  };

  const readValue = (depth: number): unknown => {
    if (depth > MAX_DEPTH) fail("Literal nested too deeply");
    skipTrivia();
    const ch = source[i];
    if (ch === "{") {
      i++;
      const obj: Record<string, unknown> = {};
      skipTrivia();
      while (source[i] !== "}") {
        const key = readKey();
        if (key === "__proto__") fail("Reserved property key");
        skipTrivia();
        if (source[i] !== ":") fail("Expected ':'");
        i++;
        obj[key] = readValue(depth + 1);
        skipTrivia();
        if (source[i] === ",") {
          i++;
          skipTrivia();
        } else if (source[i] !== "}") {
          fail("Expected ',' or '}'");
        }
      }
      i++;
      return obj;
    }
    if (ch === "[") {
      i++;
      const arr: unknown[] = [];
      skipTrivia();
      while (source[i] !== "]") {
        arr.push(readValue(depth + 1));
        skipTrivia();
        if (source[i] === ",") {
          i++;
          skipTrivia();
        } else if (source[i] !== "]") {
          fail("Expected ',' or ']'");
        }
      }
      i++;
      return arr;
    }
    if (ch === '"' || ch === "'" || ch === "`") return readString();
    if (ch === "-" || ch === "+") {
      i++;
      skipTrivia();
      const n = readNumber();
      return ch === "-" ? -n : n;
    }
    if (/[0-9.]/.test(ch ?? "")) return readNumber();
    IDENTIFIER.lastIndex = i;
    const word = IDENTIFIER.exec(source)?.[0];
    if (word !== undefined && Object.hasOwn(KEYWORDS, word)) {
      i += word.length;
      return KEYWORDS[word];
    }
    return fail("Unexpected token");
  };

  const value = readValue(0);
  return { value, end: i };
}
