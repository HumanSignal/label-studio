import fs from "node:fs";
import path from "node:path";

// The Dataset URL field is the design system Input: its frame owns the border, shadow and focus ring, so the
// import styles size the frame and never style the native input inside it.
describe("Import.prefix.css Dataset URL field", () => {
  const css = fs.readFileSync(path.join(__dirname, "Import.prefix.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const urlForm = (() => {
    const start = css.indexOf("&__url-form");
    if (start < 0) throw new Error("No rule found for &__url-form");
    return css.slice(start, css.indexOf("& + span", start));
  })();

  it("does not style the native input inside the field", () => {
    expect(urlForm).not.toMatch(/&\s+input\b/);
  });

  it("leaves the field and the buttons their design system corners and line height", () => {
    expect(urlForm).not.toMatch(/&\s+button\b/);
    expect(css).not.toMatch(/&__url-input\s*\{[^}]*border-radius/);
    expect(css).not.toMatch(/^\s{2}& button\s*\{/m);
  });

  it("sizes the field frame", () => {
    expect(css).toMatch(/&__url-input\s*\{[^}]*width:\s*320px/);
  });
});
