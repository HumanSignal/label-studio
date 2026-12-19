import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const css = fs.readFileSync(path.join(import.meta.dir, "select.module.css"), "utf8");

/** The trigger's enabled-hover block (first `&:hover:not(.isDisabled)` inside `.selectTrigger`). */
const hoverBlock = () => css.match(/&:hover:not\(\.isDisabled\)\s*\{([^}]*)\}/)?.[1] ?? "";

describe("Select trigger hover (FIT-3722)", () => {
  it("fills the trigger on hover so every dropdown built on Select reads as hovered, not only a border step", () => {
    expect(hoverBlock()).toContain("background: var(--color-primary-emphasis-subtle)");
  });

  it("keeps the open state's background while the open trigger is hovered (FIT-3722 review)", () => {
    // `&:hover:not(.isDisabled)` (0,3,0) outranks `&.isOpen` (0,2,0); `&.isOpen:hover` (0,3,0) comes later and wins.
    expect(css).toMatch(/&\.isOpen,\s*&\.isOpen:hover\s*\{[^}]*background: var\(--color-neutral-surface-active\)/);
  });

  it("keeps the disabled trigger free of the hover fill", () => {
    expect(css).toMatch(/&\.isDisabled:hover\s*\{[^}]*background: var\(--color-neutral-surface\)/);
  });
});
