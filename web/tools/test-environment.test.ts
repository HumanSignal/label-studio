import { expect, test } from "bun:test";

test("tooling runs without browser or editor globals", () => {
  expect(typeof document).toBe("undefined");
  expect("__mstOriginals" in globalThis).toBe(false);
});
