import { render, screen } from "@testing-library/react";
import { Spinner } from "./spinner";

const root = (container: HTMLElement) => container.firstElementChild as HTMLElement;
const diameter = (container: HTMLElement) => root(container).style.getPropertyValue("--spinner-size");

describe("Spinner", () => {
  it("is medium, 32 px, by default", () => {
    expect(diameter(render(<Spinner />).container)).toBe("32px");
  });

  it.each([
    ["small", "16px"],
    ["medium", "32px"],
    ["large", "64px"],
  ] as const)("draws %s at %s", (size, px) => {
    expect(diameter(render(<Spinner size={size} />).container)).toBe(px);
  });

  it("announces itself as a status named Loading", () => {
    render(<Spinner />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
  });

  it("takes the accessible name from label without printing it", () => {
    const { container } = render(<Spinner label="Preparing file" />);
    expect(screen.getByRole("status", { name: "Preparing file" })).toBeTruthy();
    expect(container.textContent).toBe("");
  });

  it("prints the label beside a small spinner with showLabel", () => {
    render(<Spinner size="small" label="Preparing file" showLabel />);
    expect(screen.getByText("Preparing file")).toBeTruthy();
  });

  it("always renders the spinner test id", () => {
    render(<Spinner />);
    expect(screen.getByTestId("spinner")).toBeTruthy();
  });

  it("fills its parent and centres the drawing with fill", () => {
    const { container } = render(<Spinner fill />);
    expect(root(container).className).toContain("fill");
  });

  it("is inline, the size of its drawing, without fill", () => {
    const { container } = render(<Spinner />);
    expect(root(container).className).not.toContain("fill");
  });
});
