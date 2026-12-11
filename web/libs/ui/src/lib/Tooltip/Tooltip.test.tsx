import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as domUtils from "@humansignal/core/lib/utils/dom";
import * as transitionUtils from "@humansignal/core/lib/utils/transition";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { Tooltip } from "./Tooltip";

const VIEWPORT_WIDTH = 1024;
const TOOLTIP_WIDTH = 60;
const TOOLTIP_HEIGHT = 32;
// The `_align_*-right` classes add a CSS margin-left (pointer offset) that the inline `left` does not include.
const ALIGN_MARGIN = 4;

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  }) as DOMRect;

describe("Tooltip", () => {
  describe("viewport overflow", () => {
    let clientWidth: PropertyDescriptor | undefined;
    let rectSpy: ReturnType<typeof spyOn> | undefined;

    beforeEach(() => {
      clientWidth = Object.getOwnPropertyDescriptor(document.documentElement, "clientWidth");
      Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: VIEWPORT_WIDTH });

      // The trigger is an icon button flush with the viewport's right edge (the Outliner's Hide/Show eye). The
      // tooltip is measured where its inline `left` plus the alignment margin puts it, as a browser would.
      rectSpy = spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (this.dataset.testid === "tooltip") {
          const left = (Number.parseFloat(this.style.left) || 0) + ALIGN_MARGIN;
          return rect(left, Number.parseFloat(this.style.top) || 0, TOOLTIP_WIDTH, TOOLTIP_HEIGHT);
        }
        return rect(VIEWPORT_WIDTH - 16, 400, 16, 16);
      });
    });

    afterEach(() => {
      rectSpy?.mockRestore();
      if (clientWidth) Object.defineProperty(document.documentElement, "clientWidth", clientWidth);
      else delete (document.documentElement as { clientWidth?: number }).clientWidth;
    });

    // FIT-3180: a tooltip near the right edge was squeezed by the viewport and wrapped one letter per line.
    it("keeps a tooltip for an edge-of-viewport trigger inside the viewport at its full width", async () => {
      render(
        <Tooltip title="Hide">
          <button type="button" aria-label="Hide region" />
        </Tooltip>,
      );

      fireEvent.mouseEnter(screen.getByRole("button", { name: "Hide region" }));

      const tooltip = await screen.findByTestId("tooltip");
      await waitFor(() => expect(tooltip.style.left).not.toBe(""));
      await waitFor(() => {
        const box = tooltip.getBoundingClientRect();
        expect(box.right).toBeLessThanOrEqual(VIEWPORT_WIDTH);
        expect(box.left).toBeGreaterThanOrEqual(0);
      });
      expect(screen.getByTestId("tooltip-body").textContent).toBe("Hide");
    });

    // Layout is not computed by jsdom and CSS modules are stubbed, so guard the stylesheet rule that stops the
    // absolutely positioned box from shrinking to the space left before the viewport edge.
    it("sizes the tooltip to its content instead of the space left before the viewport edge", () => {
      const css = readFileSync(path.join(import.meta.dir, "Tooltip.module.css"), "utf8");
      const tooltipRule = css.match(/^\.tooltip\s*\{([^}]*)/m)?.[1] ?? "";

      expect(tooltipRule).toMatch(/\bwidth:\s*max-content;/);
      expect(tooltipRule).toMatch(/\bmax-width:\s*\d+px;/);
    });
  });

  // FIT-3840: the viewport clamp re-ran on its own correction. Whenever the box does not land exactly inside the
  // viewport after one shift (wider than the viewport, or a zoomed frame that snaps it to whole pixels), it fed back
  // until React aborted with "Maximum update depth exceeded" (#185).
  describe("viewport clamp convergence", () => {
    let clientWidth: PropertyDescriptor | undefined;
    let rectSpy: ReturnType<typeof spyOn> | undefined;

    const mountTooltip = (measure: (styleLeft: number) => DOMRect) => {
      rectSpy = spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (this.dataset.testid === "tooltip") return measure(Number.parseFloat(this.style.left) || 0);
        return rect(VIEWPORT_WIDTH - 16, 400, 16, 16);
      });
      render(
        <Tooltip title="Settings">
          <button type="button" aria-label="Settings" />
        </Tooltip>,
      );
      fireEvent.mouseEnter(screen.getByRole("button", { name: "Settings" }));
      return screen.findByTestId("tooltip");
    };

    beforeEach(() => {
      clientWidth = Object.getOwnPropertyDescriptor(document.documentElement, "clientWidth");
      Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: VIEWPORT_WIDTH });
    });

    afterEach(() => {
      rectSpy?.mockRestore();
      if (clientWidth) Object.defineProperty(document.documentElement, "clientWidth", clientWidth);
      else delete (document.documentElement as { clientWidth?: number }).clientWidth;
    });

    it("settles when layout snaps the box to whole pixels and a sub-pixel overflow remains", async () => {
      // Zoomed frames lay out in snapped units: a 0.001px shift of `left` does not move the measured box, so the
      // same sub-pixel overflow is measured again after every correction.
      const tooltip = await mountTooltip((left) => rect(Math.round(left) + 0.001, 0, TOOLTIP_WIDTH, TOOLTIP_HEIGHT));
      await waitFor(() => expect(tooltip.style.left).not.toBe(""));
      await waitFor(() => expect(tooltip.getBoundingClientRect().right).toBeLessThan(VIEWPORT_WIDTH + 1));
      expect(screen.getByTestId("tooltip-body").textContent).toBe("Settings");
    });

    it("keeps the start of a tooltip wider than the viewport visible instead of oscillating", async () => {
      const wide = VIEWPORT_WIDTH + 100;
      const tooltip = await mountTooltip((left) => rect(left, 0, wide, TOOLTIP_HEIGHT));
      await waitFor(() => expect(tooltip.style.left).not.toBe(""));
      await waitFor(() => expect(tooltip.getBoundingClientRect().left).toBe(0));
    });
  });

  describe("alignment flipping", () => {
    let alignElementsSpy: ReturnType<typeof spyOn> | undefined;
    let aroundTransitionSpy: ReturnType<typeof spyOn> | undefined;

    afterEach(() => {
      alignElementsSpy?.mockRestore();
      aroundTransitionSpy?.mockRestore();
    });

    it("does not re-trigger appear animation in a loop when alignElements flips alignment", () => {
      let transitionCalls = 0;
      aroundTransitionSpy = spyOn(transitionUtils, "aroundTransition").mockImplementation((_element, callbacks) => {
        transitionCalls += 1;
        // Guard against infinite synchronous recursion if the bug regresses.
        if (transitionCalls > 10) return;
        callbacks.beforeTransition?.();
        callbacks.transition?.();
        callbacks.afterTransition?.();
      });

      // Simulate a tall tooltip whose height overflows both above and below the trigger:
      // if Tooltip feeds the flipped align state back into alignElements, it oscillates forever.
      alignElementsSpy = spyOn(domUtils, "alignElements").mockImplementation((_parent, _target, align) => ({
        left: 100,
        top: align?.startsWith("top") ? 850 : -200,
        pos: {} as any,
        align: align?.startsWith("top") ? "bottom-center" : "top-center",
      }));

      render(
        <Tooltip title="Long validation error tooltip">
          <button type="button">Submit</button>
        </Tooltip>,
      );

      fireEvent.mouseEnter(screen.getByRole("button", { name: "Submit" }));

      expect(screen.getByTestId("tooltip")).toBeInTheDocument();
      expect(transitionCalls).toBe(1);
      expect(alignElementsSpy).toHaveBeenCalledTimes(1);
    });

    it("uses the requested alignment prop rather than previously flipped alignment state on re-open", () => {
      aroundTransitionSpy = spyOn(transitionUtils, "aroundTransition").mockImplementation((_element, callbacks) => {
        callbacks.beforeTransition?.();
        callbacks.transition?.();
        callbacks.afterTransition?.();
      });

      alignElementsSpy = spyOn(domUtils, "alignElements").mockImplementation((_parent, _target, _align) => ({
        left: 100,
        top: 120,
        pos: {} as any,
        align: "bottom-center",
      }));

      render(
        <Tooltip title="Tooltip text" alignment="top-center">
          <button type="button">Hover me</button>
        </Tooltip>,
      );

      const button = screen.getByRole("button", { name: "Hover me" });
      fireEvent.mouseEnter(button);
      fireEvent.mouseLeave(button);
      fireEvent.mouseEnter(button);

      expect(alignElementsSpy).toHaveBeenCalledTimes(2);
      expect(alignElementsSpy.mock.calls[0]?.[2]).toBe("top-center");
      expect(alignElementsSpy.mock.calls[1]?.[2]).toBe("top-center");
    });
  });
});
