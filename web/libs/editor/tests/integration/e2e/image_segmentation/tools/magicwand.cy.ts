import { Hotkeys, ImageView, LabelStudio, Labels, Sidebar } from "@humansignal/frontend-test/helpers/LSF";
import { decode } from "@thi.ng/rle-pack";
import {
  GRID,
  gridImageDataURL,
  magicWandConfig,
  magicWandConfigAligned,
  magicWandData,
} from "../../../data/image_segmentation/tools/magicwand";
import { drawMask } from "../../../../../src/utils/magic-wand";

type ImageBox = { left: number; top: number; width: number; height: number };

/**
 * Passes where the picture is inside the drawing area, so clicks land on it wherever alignment puts it.
 * The *Relative helpers measure from the drawing area's top-left corner, which only matches a left-aligned image.
 * The picture users see is the Konva image node on the stage (the <img> element is hidden), so measure that.
 */
const withImageBox = (fn: (box: ImageBox, image: any) => void) => {
  const getImage = (win: Window) =>
    (win as any).Htx.annotationStore.selected.objects.find((o: any) => o.type === "image");

  ImageView.waitForImage();
  // The toolbar appears once the image has loaded and narrows the viewer, which moves a centered or right-aligned
  // image. Wait for it, and for the image to pick up the new viewer width, before measuring.
  ImageView.toolBar.should("be.visible");
  cy.window().should((win) => {
    const image = getImage(win);
    expect(image.containerWidth, "viewer width").to.equal(image.containerRef.offsetWidth);
  });
  cy.window().then((win) => {
    const image = getImage(win);
    const stage = image.stageRef;
    // relative to the stage container, which is the drawing area
    const { x, y, width, height } = stage.find("Image")[0].getClientRect();

    // alignment only moves the image when it's narrower than the viewer
    expect(width, "image width").to.be.lessThan(stage.width() - 100);
    fn({ left: x, top: y, width, height }, image);
  });
};

/** Drawing area coordinates of a pixel of the grid image. */
const atPixel = (box: ImageBox, x: number, y: number): [number, number] => [
  box.left + (x / GRID.width) * box.width,
  box.top + (y / GRID.height) * box.height,
];

/** Bounding box of a brush region's mask, in image pixels. */
const maskBounds = (rle: number[], width: number) => {
  const pixels = decode(new Uint8Array(rle));
  let [minX, minY, maxX, maxY] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -1, -1];

  for (let i = 3; i < pixels.length; i += 4) {
    if (!pixels[i]) continue;
    const x = ((i - 3) / 4) % width;
    const y = Math.floor((i - 3) / 4 / width);

    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
};

describe("Image segmentation - Tools - MagicWand", () => {
  const selectMagicWandTool = () => {
    ImageView.toolBar
      .find('[aria-label="magicwand"]')
      .should("be.visible")
      .click()
      .should("have.class", "lsf-tool_active");
  };

  it("creates a labeled magic-wand region and serializes mask payload", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.clickAtRelative(0.35, 0.15);

    Sidebar.hasRegions(1);

    LabelStudio.serialize().then((result) => {
      const regionPayload = result.find((entry) => Array.isArray(entry.value.rle));
      const labelsPayload = result.find((entry) => Array.isArray(entry.value.labels));

      expect(Boolean(regionPayload), "regionPayload exists").to.equal(true);
      expect(Boolean(labelsPayload), "labelsPayload exists").to.equal(true);
      expect(labelsPayload?.value.labels).to.deep.equal(["Cloud"]);
      expect(Array.isArray(regionPayload?.value.rle)).to.equal(true);
      expect(regionPayload?.value.rle.length ?? 0).to.be.greaterThan(0);
    });
  });

  it("supports undo and redo after magic-wand region creation", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.clickAtRelative(0.35, 0.15);
    Sidebar.hasRegions(1);

    Hotkeys.undo();
    Sidebar.hasRegions(0);

    Hotkeys.redo();
    Sidebar.hasRegions(1);
  });

  it("keeps magic-wand tool stable when clicking already active tool button", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    ImageView.toolBar.find('[aria-label="magicwand"]').click().should("have.class", "lsf-tool_active");

    Labels.select("Shadow");
    ImageView.clickAtRelative(0.45, 0.2);
    Sidebar.hasRegions(1);

    LabelStudio.serialize().then((result) => {
      const labelsPayload = result.find((entry) => Array.isArray(entry.value.labels));

      expect(Boolean(labelsPayload), "labelsPayload exists").to.equal(true);
      expect(labelsPayload?.value.labels).to.deep.equal(["Shadow"]);
    });
  });

  it("supports multi-label magic-wand workflow with zoom and region relabeling", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.clickAtRelative(0.35, 0.15);
    Sidebar.hasRegions(1);

    cy.get('button[aria-label="zoom-in"]').click().click().click();
    Hotkeys.unselectAllRegions();
    Labels.select("Shadow");
    ImageView.clickAtRelative(0.78, 0.78);
    cy.get(".lsf-tree__node:not(.lsf-tree__node_type_footer) .lsf-tree-node-content-wrapper")
      .its("length")
      .should("be.gte", 1);

    Sidebar.findRegionByIndex(0).click();
    Labels.select("Shadow");
    cy.get(".lsf-tree__node:not(.lsf-tree__node_type_footer) .lsf-tree-node-content-wrapper")
      .its("length")
      .should("be.gte", 1);

    LabelStudio.serialize().then((result) => {
      const labelEntries = result.filter((entry) => Array.isArray(entry.value.labels));

      expect(labelEntries.length).to.be.greaterThan(0);
      expect(labelEntries.some((entry) => entry.value.labels.includes("Shadow"))).to.equal(true);
    });
  });

  it("creates a fresh magic-wand region after undo without stale cache reuse", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.clickAtRelative(0.3, 0.14);
    Sidebar.hasRegions(1);

    LabelStudio.serialize().then((beforeUndo) => {
      const before = beforeUndo.find((entry) => Array.isArray(entry.value.rle));
      const beforeId = before?.id;
      expect(Boolean(before), "region before undo exists").to.equal(true);

      Hotkeys.undo();
      Sidebar.hasRegions(0);

      ImageView.clickAtRelative(0.72, 0.68);
      Sidebar.hasRegions(1);

      LabelStudio.serialize().then((afterRedoPath) => {
        const after = afterRedoPath.find((entry) => Array.isArray(entry.value.rle));
        expect(Boolean(after), "region after redo exists").to.equal(true);
        expect(after?.id).to.not.equal(beforeId);
      });
    });
  });

  it("supports drag-threshold magic-wand drawing deterministically", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.drawRectRelative(0.35, 0.15, 0.22, 0.28);
    Sidebar.hasRegions(1);

    LabelStudio.serialize().then((result) => {
      const regionPayload = result.find((entry) => Array.isArray(entry.value.rle));

      expect(Boolean(regionPayload), "regionPayload exists").to.equal(true);
      expect(regionPayload?.value.rle.length ?? 0).to.be.greaterThan(0);
    });
  });

  it("supports mostly-vertical drag-threshold adjustments deterministically", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    selectMagicWandTool();
    Labels.select("Cloud");

    // Keep horizontal delta small and vertical delta large to exercise an alternate threshold path.
    ImageView.drawRectRelative(0.42, 0.18, 0.02, 0.32);
    Sidebar.hasRegions(1);

    LabelStudio.serialize().then((result) => {
      const regionPayload = result.find((entry) => Array.isArray(entry.value.rle));

      expect(Boolean(regionPayload), "regionPayload exists").to.equal(true);
      expect(regionPayload?.value.rle.length ?? 0).to.be.greaterThan(0);
    });
  });

  it("creates stable magic-wand results after zooming out", () => {
    LabelStudio.params().config(magicWandConfig).data(magicWandData).withResult([]).init();
    LabelStudio.waitForImageReady();

    cy.get('button[aria-label="zoom-out"]').click().click().click();
    selectMagicWandTool();
    Labels.select("Cloud");
    ImageView.clickAtRelative(0.35, 0.15);
    Sidebar.hasRegions(1);
  });

  it("covers drawMask utility edge paths deterministically", () => {
    const width = 6;
    const height = 6;
    const data = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        data[i] = x * 20;
        data[i + 1] = y * 20;
        data[i + 2] = 120;
        data[i + 3] = 255;
      }
    }

    const imageData = { data } as ImageData;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    expect(ctx).to.exist;
    if (!ctx) throw new Error("Canvas context is required for drawMask utility test");

    const mask = drawMask(imageData, ctx, width, height, 2, 2, 35, "#00ff00", 1, 2, false);
    expect(mask).to.exist;
    if (!mask) throw new Error("Expected drawMask to produce a mask");

    expect(mask.bounds.minX).to.be.at.least(0);
    expect(mask.bounds.minY).to.be.at.least(0);
    expect(mask.bounds.maxX).to.be.at.most(width - 1);
    expect(mask.bounds.maxY).to.be.at.most(height - 1);

    const broadMask = drawMask(imageData, ctx, width, height, 0, 0, 255, "#00ff00", 1, 4, false);
    expect(broadMask).to.exist;
    if (!broadMask) throw new Error("Expected broad drawMask to produce a mask");

    expect(Array.from(broadMask.data).some((value) => value === 1)).to.equal(true);
  });

  for (const alignment of ["center", "right"] as const) {
    describe(`with horizontalAlignment="${alignment}"`, () => {
      // the cell spanning 700..800 x 300..400 px: right of the image's middle, so a seed taken from the
      // stage's corner instead of the image's lands in another cell
      const cell = { left: 700, top: 300, right: 800, bottom: 400 };

      const fillsCell = () => {
        Sidebar.hasRegions(1);
        LabelStudio.serialize().then((result) => {
          const region = result.find((entry) => Array.isArray(entry.value.rle));
          expect(region, "magic wand region").to.exist;

          const bounds = maskBounds(region.value.rle, region.original_width);
          // the mask is traced at screen resolution and scaled up, so its edges are a few pixels soft
          expect(bounds.minX, "left").to.be.closeTo(cell.left, 10);
          expect(bounds.maxX, "right").to.be.closeTo(cell.right, 10);
          expect(bounds.minY, "top").to.be.closeTo(cell.top, 10);
          expect(bounds.maxY, "bottom").to.be.closeTo(cell.bottom, 10);
        });
      };

      beforeEach(() => {
        LabelStudio.params()
          .config(magicWandConfigAligned(alignment))
          .data({ image: gridImageDataURL() })
          .withResult([])
          .init();
        LabelStudio.waitForImageReady();
      });

      it("shows the magic wand preview over the picture", () => {
        withImageBox((box, image) => {
          ImageView.drawingArea.then((el) => {
            const area = el[0].getBoundingClientRect();
            const overlay = image.overlayRef.getBoundingClientRect();

            expect(overlay.left - area.left, "preview left").to.be.closeTo(box.left, 1);
            expect(overlay.top - area.top, "preview top").to.be.closeTo(box.top, 1);

            // The preview must be drawn above the stage, not hidden under it. elementFromPoint skips elements with
            // pointer-events: none, so let the overlay take hits while checking what is on top of the picture.
            const overlayEl = image.overlayRef as HTMLCanvasElement;
            overlayEl.style.pointerEvents = "auto";
            const onTop = overlayEl.ownerDocument.elementFromPoint(area.left + box.left + 5, area.top + box.top + 5);
            overlayEl.style.pointerEvents = "";
            expect(onTop, "element on top of the picture").to.equal(overlayEl);
          });
        });
      });

      it("fills the cell the user clicks", () => {
        selectMagicWandTool();
        Labels.select("Cloud");
        withImageBox((box) => {
          ImageView.clickAt(...atPixel(box, 750, 350));
        });
        fillsCell();
      });

      it("fills the cell the user clicks after zooming in", () => {
        // two steps keep the picture narrower than the viewer, so it is still aligned
        cy.get('button[aria-label="zoom-in"]').click().click();
        selectMagicWandTool();
        Labels.select("Cloud");
        withImageBox((box) => {
          ImageView.clickAt(...atPixel(box, 750, 350));
        });
        fillsCell();
      });
    });
  }
});
