/**
 * Unit tests for Image tag negativeZoom behavior (tags/object/Image/Image.js).
 */
if (typeof globalThis.structuredClone === "undefined") {
  globalThis.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}

import { types } from "mobx-state-tree";

mockModule("../../../../tools", () => ({
  Selection: { create: () => ({}) },
  Zoom: { create: () => ({}) },
  Brightness: { create: () => ({}) },
  Contrast: { create: () => ({}) },
  Rotate: { create: () => ({}) },
}));

let ImageModel;
let Root;

const defaultHistory = {
  freeze: () => {},
  unfreeze: () => {},
  history: { length: 0 },
};

function createImage(imageOverrides = {}) {
  const store = Root.create({
    annotation: {
      toNames: new Map(),
      regionStore: { regions: [], suggestions: [] },
      history: defaultHistory,
      names: new Map(),
      image: {
        name: "img",
        value: "$url",
        type: "image",
        zoomby: "1.2",
        crossorigin: "anonymous",
        horizontalalignment: "left",
        verticalalignment: "top",
        defaultzoom: "fit",
        ...imageOverrides,
      },
    },
    settings: { invertedZoom: false },
  });
  return store.annotation.image;
}

function setSizes(image, naturalWidth, naturalHeight, containerWidth, containerHeight) {
  const entity = image.currentImageEntity;
  entity.setNaturalWidth(naturalWidth);
  entity.setNaturalHeight(naturalHeight);
  entity.setContainerWidth(containerWidth);
  entity.setContainerHeight(containerHeight);
}

describe("Image negativeZoom", () => {
  beforeAll(async () => {
    const mod = await import(`../Image.js?bun_reload=${Date.now()}`);
    ImageModel = mod.ImageModel;

    const MockAnnotation = types
      .model("MockAnnotation", {
        pk: types.optional(types.maybeNull(types.string), null),
        toNames: types.optional(types.frozen(), new Map()),
        regionStore: types.optional(
          types.model({
            regions: types.optional(types.array(types.frozen()), []),
            suggestions: types.optional(types.array(types.frozen()), []),
          }),
          {},
        ),
        history: types.optional(types.frozen(), defaultHistory),
        names: types.optional(types.frozen(), new Map()),
        image: ImageModel,
      })
      .actions(() => ({
        addRegion: mock(),
        reinitHistory: mock(),
        unselectAll: mock(),
      }));

    Root = types
      .model("Root", {
        annotation: MockAnnotation,
        settings: types.optional(types.model({ invertedZoom: types.optional(types.boolean, false) }), {}),
      })
      .volatile(() => ({
        task: { dataObj: { url: "https://example.com/img.jpg" } },
      }))
      .views((self) => ({
        get annotationStore() {
          return { selected: self.annotation, selectedHistory: null };
        },
      }));
  });

  it("allows zooming out below 1 when negativezoom is true", () => {
    const image = createImage({ negativezoom: true });
    setSizes(image, 100, 100, 200, 200);

    image.setZoom(1);
    image.handleZoom(-1);

    expect(image.currentZoom).toBeLessThan(1);
    expect(image.currentZoom).toBeCloseTo(1 / 1.2, 5);
  });

  it("allows inertial wheel zoom out below 1 when negativezoom is true", () => {
    const image = createImage({ negativezoom: true });
    setSizes(image, 100, 100, 200, 200);

    image.setZoom(1);
    image.handleZoom(100, { x: 100, y: 100 }, true);

    expect(image.currentZoom).toBeLessThan(1);
  });

  it("clamps negative zoom at MIN_ZOOM (0.1)", () => {
    const image = createImage({ negativezoom: true });
    setSizes(image, 100, 100, 200, 200);

    image.setZoom(0.01);

    expect(image.currentZoom).toBe(0.1);
  });

  it("clamps zoom to 1 when negativezoom is false (default)", () => {
    const image = createImage({ negativezoom: false });
    setSizes(image, 100, 100, 200, 200);

    image.setZoom(0.5);
    expect(image.currentZoom).toBe(1);

    image.handleZoom(-1);
    expect(image.currentZoom).toBe(1);
  });

  it("keeps currentZoom at 1 on sizeToFit when maxScale <= 1 and negativezoom is true", () => {
    const image = createImage({ negativezoom: true });
    // natural 400x400 in 200x200 container => maxScale = 0.5
    setSizes(image, 400, 400, 200, 200);

    image.sizeToFit();
    expect(image.currentZoom).toBe(1);
    expect(image.stageZoom).toBe(0.5);
    expect(image.zoomScale).toBe(1);

    // Zooming out from fit should reduce currentZoom below 1
    image.handleZoom(-1);
    expect(image.currentZoom).toBeLessThan(1);
  });

  it("scales stageZoom * zoomScale monotonically when zooming out with maxScale <= 1", () => {
    const image = createImage({ negativezoom: true });
    // natural 400x400 in 200x200 container => maxScale = 0.5
    setSizes(image, 400, 400, 200, 200);

    const scales = [1, 0.8, 0.58, 0.5, 0.48, 0.25, 0.1];
    let prevEffectiveScale = Number.POSITIVE_INFINITY;

    for (const scale of scales) {
      image.setZoom(scale);
      const effectiveScale = image.stageZoom * image.zoomScale;
      expect(effectiveScale).toBeCloseTo(image.maxScale * scale, 5);
      expect(effectiveScale).toBeLessThan(prevEffectiveScale);
      prevEffectiveScale = effectiveScale;
    }
  });
});
