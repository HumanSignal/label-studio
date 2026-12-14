import { ImageView, LabelStudio, Sidebar } from "@humansignal/frontend-test/helpers/LSF";
import { Hotkeys } from "@humansignal/frontend-test/helpers/LSF/Hotkeys";
import {
  imageData,
  imageToolsConfig,
  imageToolsConfigAligned,
  imageToolsConfigWithRotate,
} from "../../data/image_segmentation/stage_interactions";

type ImageBox = { left: number; top: number; width: number; height: number };

/**
 * Passes where the picture is inside the drawing area, so interactions land on it wherever alignment puts it.
 * The *Relative helpers measure from the drawing area's top-left corner, which only matches a left-aligned image.
 * The picture users see is the Konva image node on the stage (the <img> element is hidden), so measure that.
 */
const withImageBox = (fn: (box: ImageBox) => void) => {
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
    fn({ left: x, top: y, width, height });
  });
};

/** A point given as fractions of the picture, in drawing area coordinates. */
const at = (box: ImageBox, x: number, y: number): [number, number] => [
  box.left + x * box.width,
  box.top + y * box.height,
];

describe("Image Segmentation Stage Interactions", () => {
  it("should not be able to draw outside of image's boundaries", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    // Check all interactions at space between

    ImageView.selectRectangleToolByButton();
    // two clicks
    ImageView.clickAtRelative(1.1, 0.4);
    ImageView.clickAtRelative(1.3, 0.5);
    // drag and drop
    ImageView.drawRectRelative(1.1, 0.4, 0.2, 0.2);
    // dblclick
    ImageView.dblClickAtRelative(1.1, 0.4);

    ImageView.selectEllipseToolByButton();
    // two clicks
    ImageView.clickAtRelative(1.1, 0.4);
    ImageView.clickAtRelative(1.3, 0.5);
    // drag and drop
    ImageView.drawRectRelative(1.1, 0.4, 0.2, 0.2);
    // dblclick
    ImageView.dblClickAtRelative(1.1, 0.4);

    ImageView.selectPolygonToolByButton();
    // draw triangle
    ImageView.drawPolygonRelative(
      [
        [1.1, 0.4],
        [1.3, 0.5],
        [1.1, 0.6],
      ],
      true,
    );
    // dblclick
    ImageView.dblClickAtRelative(1.1, 0.4);

    ImageView.selectKeypointToolByButton();
    // click
    ImageView.clickAtRelative(1.1, 0.4);

    ImageView.selectBrushToolByButton();
    // click
    ImageView.clickAtRelative(1.1, 0.4);
    // draw
    ImageView.drawRectRelative(1.1, 0.4, 0.2, 0.2);

    Sidebar.hasRegions(0);
  });

  it("should be able to draw outside of initial image boundaries after zoom (Rectangle)", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    for (let i = 0; i < 10; i++) {
      ImageView.zoomInWithHotkey();
    }

    ImageView.selectRectangleToolByButton();
    // two clicks
    ImageView.clickAtRelative(0.8, 0.1);
    ImageView.clickAtRelative(0.9, 0.2);
    Sidebar.hasRegions(1);
    // drag and drop
    ImageView.drawRectRelative(0.8, 0.3, 0.1, 0.1);
    Sidebar.hasRegions(2);
    // dblclick
    ImageView.dblClickAtRelative(0.8, 0.5);
    Sidebar.hasRegions(3);
  });
  it("should be able to draw outside of initial image boundaries after zoom (Ellipse)", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    for (let i = 0; i < 10; i++) {
      ImageView.zoomInWithHotkey();
    }

    ImageView.selectEllipseToolByButton();
    // two clicks
    ImageView.clickAtRelative(0.8, 0.1);
    ImageView.clickAtRelative(0.9, 0.2);
    Sidebar.hasRegions(1);
    // drag and drop
    ImageView.drawRectRelative(0.8, 0.3, 0.1, 0.1);
    Sidebar.hasRegions(2);
    // dblclick
    ImageView.dblClickAtRelative(0.8, 0.5);
    Sidebar.hasRegions(3);
  });
  it("should be able to draw outside of initial image boundaries after zoom (Polygon)", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    for (let i = 0; i < 10; i++) {
      ImageView.zoomInWithHotkey();
    }

    ImageView.selectPolygonToolByButton();
    // draw triangle
    ImageView.drawPolygonRelative(
      [
        [0.8, 0.1],
        [0.9, 0.2],
        [0.8, 0.3],
      ],
      false,
    );
    // Wait for polygon segments to be rendered before closing (yield to render loop)
    ImageView.drawingArea.get("canvas").should("be.visible");
    cy.window().then(
      (win) => new Promise<void>((r) => win.requestAnimationFrame(() => win.requestAnimationFrame(() => r()))),
    );
    ImageView.clickAtRelative(0.8, 0.1);
    Sidebar.hasRegions(1);
    // dblclick
    ImageView.dblClickAtRelative(0.8, 0.4);
    Sidebar.hasRegions(2);
  });
  it("should be able to draw outside of initial image boundaries after zoom (KeyPoint)", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    for (let i = 0; i < 10; i++) {
      ImageView.zoomInWithHotkey();
    }

    ImageView.selectKeypointToolByButton();
    // click
    ImageView.clickAtRelative(0.8, 0.4);
    Sidebar.hasRegions(1);
  });
  it("should be able to draw outside of initial image boundaries after zoom (Brush)", () => {
    LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
    LabelStudio.waitForObjectsReady();

    for (let i = 0; i < 10; i++) {
      ImageView.zoomInWithHotkey();
    }

    ImageView.selectBrushToolByButton();
    // click
    ImageView.clickAtRelative(0.8, 0.1);
    Sidebar.hasRegions(1);
    // draw
    Hotkeys.unselectAllRegions();
    ImageView.drawRectRelative(0.8, 0.4, 0.1, 0.2);
    Sidebar.hasRegions(2);
  });

  for (const alignment of ["center", "right"] as const) {
    describe(`with horizontalAlignment="${alignment}"`, () => {
      beforeEach(() => {
        LabelStudio.params().config(imageToolsConfigAligned(alignment)).data(imageData).withResult([]).init();
        LabelStudio.waitForObjectsReady();
      });

      it("should draw where the user clicks on the image", () => {
        withImageBox((box) => {
          ImageView.selectKeypointToolByButton();
          ImageView.clickAt(...at(box, 0.9, 0.5));
          Hotkeys.unselectAllRegions();

          ImageView.selectRectangleToolByButton();
          ImageView.drawRect(...at(box, 0.6, 0.2), 0.3 * box.width, 0.3 * box.height);
          Hotkeys.unselectAllRegions();

          ImageView.selectPolygonToolByButton();
          ImageView.drawPolygon([at(box, 0.6, 0.6), at(box, 0.9, 0.6), at(box, 0.9, 0.9)], true);
        });
        Sidebar.hasRegions(3);

        LabelStudio.serialize().then((result) => {
          const keypoint = result.find((r) => r.type === "keypoint");
          expect(keypoint?.value.x).to.be.closeTo(90, 1);
          expect(keypoint?.value.y).to.be.closeTo(50, 1);

          const rect = result.find((r) => r.type === "rectangle");
          expect(rect?.value.x).to.be.closeTo(60, 1);
          expect(rect?.value.width).to.be.closeTo(30, 1);

          const polygon = result.find((r) => r.type === "polygon");
          const [first, second, third] = polygon?.value.points ?? [];
          expect(first[0]).to.be.closeTo(60, 1);
          expect(second[0]).to.be.closeTo(90, 1);
          expect(third[1]).to.be.closeTo(90, 1);
        });
      });

      it("should not draw in the whitespace left of the image", () => {
        withImageBox((box) => {
          ImageView.selectKeypointToolByButton();
          ImageView.clickAt(...at(box, -0.1, 0.5));

          ImageView.selectRectangleToolByButton();
          ImageView.drawRect(...at(box, -0.3, 0.2), 0.2 * box.width, 0.3 * box.height);
        });
        Sidebar.hasRegions(0);
      });
    });
  }

  describe("Rotate and Zoom toolbar", () => {
    it("should rotate image left and right via toolbar buttons", () => {
      LabelStudio.params().config(imageToolsConfigWithRotate).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.rotateLeft();
      ImageView.rotateRight();
      ImageView.rotateRight();
      ImageView.rotateLeft();
      // Image still visible after rotations
      ImageView.drawingArea.get("canvas").should("be.visible");
    });

    it("should rotate image via keyboard shortcuts (alt+ArrowLeft, alt+ArrowRight)", () => {
      LabelStudio.params().config(imageToolsConfigWithRotate).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      cy.get("body").focus().trigger("keydown", { key: "ArrowLeft", altKey: true });
      cy.get("body").focus().trigger("keydown", { key: "ArrowRight", altKey: true });
      ImageView.drawingArea.get("canvas").should("be.visible");
    });

    it("should allow drawing after rotate", () => {
      LabelStudio.params().config(imageToolsConfigWithRotate).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.rotateRight();
      ImageView.selectRectangleToolByButton();
      ImageView.drawRectRelative(0.2, 0.2, 0.3, 0.3);
      Sidebar.hasRegions(1);
    });

    it("should zoom in and out via toolbar buttons", () => {
      LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.zoomInByButton();
      ImageView.zoomInByButton();
      ImageView.zoomOutByButton();
      ImageView.drawingArea.get("canvas").should("be.visible");
    });

    it("should zoom to fit and zoom to actual size via flyout", () => {
      LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.toolBar.find('[title="Zoom presets (click to see options)"]').click();
      cy.contains("Zoom to fit").click();
      ImageView.drawingArea.get("canvas").should("be.visible");

      ImageView.toolBar.find('[title="Zoom presets (click to see options)"]').click();
      cy.contains("Zoom to actual size").click();
      ImageView.drawingArea.get("canvas").should("be.visible");
    });

    it("should toggle pan tool", () => {
      LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.toolBar.find('[aria-label="pan"]').should("be.visible").click();
      ImageView.toolBar.find('[aria-label="pan"]').should("have.class", "lsf-tool_active");
      ImageView.toolBar.find('[aria-label="pan"]').click();
      ImageView.toolBar.find('[aria-label="pan"]').should("not.have.class", "lsf-tool_active");
    });

    it("should pan the stage when pan tool is active and user drags", () => {
      LabelStudio.params().config(imageToolsConfig).data(imageData).withResult([]).init();
      LabelStudio.waitForImageReady();

      ImageView.zoomInByButton();
      ImageView.zoomInByButton();
      ImageView.toolBar.find('[aria-label="pan"]').click();
      ImageView.toolBar.find('[aria-label="pan"]').should("have.class", "lsf-tool_active");

      ImageView.drawingArea
        .scrollIntoView()
        .trigger("mousedown", 100, 100, { eventConstructor: "MouseEvent", button: 0, buttons: 1 })
        .trigger("mousemove", 150, 100, {
          eventConstructor: "MouseEvent",
          button: 0,
          buttons: 1,
          movementX: 50,
          movementY: 0,
        })
        .trigger("mouseup", 150, 100, { eventConstructor: "MouseEvent", button: 0, buttons: 1 });

      ImageView.drawingArea.get("canvas").should("be.visible");
    });
  });
});
