// @isolated-modules AppStore freezes MST Registry tag unions on first use; isolate so video control tags register before AppStore initializes.
import { destroy } from "mobx-state-tree";
import "../../../visual/View";
import "../index";
import "../../../control/TimelineLabels";
import "../../../control/VideoRectangle";
import "../../../control/VideoVectorLabels";
import "../../../control/Labels/Labels";
import AppStore from "../../../../stores/AppStore";

const TIMELINE_AND_BOX = `
  <View>
    <Video name="video" value="$video"/>
    <TimelineLabels name="timeline" toName="video"><Label value="Action"/></TimelineLabels>
    <VideoRectangle name="box" toName="video"/>
  </View>
`;

const ALL_CONTROLS = `
  <View>
    <Video name="video" value="$video"/>
    <TimelineLabels name="timeline" toName="video"><Label value="Action"/></TimelineLabels>
    <TimelineLabels name="phase" toName="video"><Label value="Start"/></TimelineLabels>
    <VideoRectangle name="box" toName="video"/>
    <VideoVectorLabels name="vector" toName="video"><Label value="Road"/></VideoVectorLabels>
    <Labels name="objects" toName="video"><Label value="Person"/><Label value="Action"/></Labels>
  </View>
`;

const BOX = { x: 10, y: 10, width: 20, height: 20 };

describe("Video regions with several label controls", () => {
  let store;
  let annotation;
  let video;

  function open(config, results = []) {
    store = AppStore.create(
      { config, task: { id: 1, data: JSON.stringify({ video: "video.mp4" }) }, interfaces: ["basic"] },
      { events: { hasEvent: () => false, invoke: () => {} }, messages: {}, settings: {} },
    );
    store.initializeStore({});
    window.Htx = store;
    annotation = store.annotationStore.addAnnotation({ result: [] });
    store.annotationStore.selectAnnotation(annotation.id);
    annotation.deserializeResults(results);
    video = annotation.names.get("video");
    video.setLength(100);
    video.ref.current = { duration: 4 };
  }

  function select(labels) {
    for (const [control, label] of Object.entries(labels)) {
      annotation.names.get(control).findLabel(label).setSelected(true);
    }
  }

  const controlsOf = (region) => region.results.map((result) => result.from_name.name);

  afterEach(() => {
    destroy(store);
    delete window.Htx;
  });

  it("does not export a VideoRectangle as a second timelinelabels result", () => {
    open(TIMELINE_AND_BOX);
    select({ timeline: "Action" });
    video.addTimelineRegion({ frame: 20 }).setRange([20, 53]);
    select({ timeline: "Action" });
    video.addVideoRegion(BOX);

    const results = annotation.serializeAnnotation();

    expect(results.map((result) => result.type)).toEqual(["timelinelabels", "videorectangle"]);
    expect(results[0].value.ranges).toEqual([{ start: 20, end: 53 }]);
  });

  it("puts only its own labels and generic Labels on each type of region", () => {
    const labels = { timeline: "Action", phase: "Start", vector: "Road", objects: "Person" };
    open(ALL_CONTROLS);

    select(labels);
    expect(controlsOf(video.addVideoRegion(BOX))).toEqual(["box", "objects"]);
    select(labels);
    expect(controlsOf(video.addVideoVectorRegion({ vertices: [{ id: "v1", x: 10, y: 10 }], closed: false }))).toEqual([
      "vector",
      "objects",
    ]);
    select(labels);
    expect(controlsOf(video.addTimelineRegion({ frame: 5 }))).toEqual(["timeline", "phase", "objects"]);
  });

  it("restores the labels of a VideoRectangle to Labels, not to TimelineLabels with the same label", () => {
    const value = {
      framesCount: 100,
      duration: 4,
      sequence: [{ frame: 5, enabled: true, ...BOX }],
      labels: ["Action"],
    };
    open(ALL_CONTROLS, [{ id: "box-1", from_name: "box", to_name: "video", type: "videorectangle", value }]);

    expect(controlsOf(annotation.regions[0])).toEqual(["box", "objects"]);

    const results = annotation.serializeAnnotation();

    expect(results.map((result) => result.type)).toEqual(["videorectangle"]);
    expect(results[0].value.labels).toEqual(["Action"]);
  });
});
