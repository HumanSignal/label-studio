import { render } from "@testing-library/react";
import type { IconWeight } from "./icons";
import {
  AnnotationDraftIcon,
  AnnotationPredictionIcon,
  AnnotationPropagatedIcon,
  AnnotationSubmittedIcon,
  AnnotationUpdatedIcon,
  ChatCircleWarningIcon,
} from "./custom-icons";

const CUSTOM_ICONS = {
  AnnotationSubmittedIcon,
  AnnotationDraftIcon,
  AnnotationUpdatedIcon,
  AnnotationPropagatedIcon,
  AnnotationPredictionIcon,
  ChatCircleWarningIcon,
};
const WEIGHTS: IconWeight[] = ["thin", "light", "regular", "bold", "fill", "duotone"];

describe("custom icons", () => {
  it.each(Object.entries(CUSTOM_ICONS))("%s draws on the Phosphor grid in currentColor", (_name, Icon) => {
    const { container } = render(<Icon size={20} />);
    const svg = container.querySelector("svg");

    expect(svg?.getAttribute("viewBox")).toBe("0 0 256 256");
    expect(svg?.getAttribute("width")).toBe("20");
    // Colour comes from the parent (currentColor), never a baked-in hex.
    expect(svg?.innerHTML).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(svg?.innerHTML).toMatch(/currentColor/);
  });

  it.each(Object.entries(CUSTOM_ICONS))("%s renders for every Phosphor weight", (_name, Icon) => {
    for (const weight of WEIGHTS) {
      const { container } = render(<Icon weight={weight} />);
      expect(container.querySelector("svg path, svg rect")).not.toBeNull();
    }
  });

  it("gives each icon its own drawing", () => {
    const drawings = Object.values(CUSTOM_ICONS).map((Icon) => render(<Icon />).container.innerHTML);
    expect(new Set(drawings).size).toBe(drawings.length);
  });
});
