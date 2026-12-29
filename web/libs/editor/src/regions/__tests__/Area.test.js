import { applySnapshot, destroy, getSnapshot, types } from "mobx-state-tree";
import TimeTraveller from "../../core/TimeTraveller";
import "../../tags/object/Video";
import "../../stores/RegionStore";
import Area from "../Area";

describe("Video area history", () => {
  let previousHtx;

  beforeEach(() => {
    previousHtx = window.Htx;
    window.Htx = { annotationStore: { names: new Map([["video", { type: "video" }]]) } };
  });

  afterEach(() => {
    window.Htx = previousHtx;
  });

  it.each(["undo", "reset"])("keeps global choices out of the timeline on %s", (action) => {
    const value = { choices: ["Rally"] };
    const areas = types.map(Area).create({
      scene: {
        id: "scene",
        object: "video",
        value,
        results: [{ id: "result", type: "choices", from_name: "scene", to_name: "video", value }],
      },
      clip: { id: "clip", object: "video", ranges: [{ start: 3, end: 5 }] },
      box: { id: "box", object: "video", sequence: [{ frame: 1, enabled: true, x: 5, y: 10, width: 20, height: 30 }] },
    });
    const history = TimeTraveller.create({}, { targetStore: areas });

    try {
      const original = getSnapshot(areas);
      expect(original.scene.classification).toBe(true);
      applySnapshot(areas.get("scene").results[0].value, { choices: ["Break"] });
      const edited = getSnapshot(areas);
      expect(edited.scene.results[0].value.choices).toEqual(["Break"]);

      history[action]();

      expect(getSnapshot(areas)).toEqual(original);

      if (action === "undo") {
        history.redo();
        expect(getSnapshot(areas)).toEqual(edited);
      }
    } finally {
      destroy(history);
      destroy(areas);
    }
  });
});
