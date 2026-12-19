import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { LSFWrapper } from "../lsf-sdk";

/**
 * The success toasts of work the user submits are flagged `isWork`, so the host can add to them (UTC-1719:
 * a note that the work was made while acting as another role). Draft autosave and failures are not work.
 */
describe("LSFWrapper operation toasts", () => {
  let wrapper;
  let invoke;

  beforeEach(() => {
    invoke = mock();
    // The editor itself is not under test: only the wrapper's toasts are
    spyOn(LSFWrapper.prototype, "initLabelStudio").mockImplementation(() => {});
    const datamanager = {
      invoke,
      store: { project: { id: 1 }, users: [] },
      hasInterface: () => false,
      apiCall: mock(() => Promise.resolve({ $meta: { status: 200 } })),
    };
    wrapper = new LSFWrapper(datamanager, null, { task: { id: 5, allow_skip: true }, isLabelStream: false });
    wrapper.shouldExitStream = mock(() => false);
    wrapper.shouldLoadNext = mock(() => false);
    wrapper.prepareData = mock(() => ({}));
    wrapper.saveUserLabels = mock(() => Promise.resolve());
    wrapper.withinLoadingState = mock((callback) => callback());
    wrapper.loadTask = mock(() => Promise.resolve());
    wrapper.submitCurrentAnnotation = mock(() => Promise.resolve({ $meta: { status: 201 } }));
  });

  afterEach(() => {
    mock.restore();
  });

  it("flags the saved toast as work", async () => {
    await wrapper.onSubmitAnnotation();

    expect(invoke).toHaveBeenCalledWith("toast", {
      message: "Annotation saved successfully",
      type: "info",
      isWork: true,
    });
  });

  it("flags the updated toast as work", async () => {
    await wrapper.onUpdateAnnotation({}, { pk: 9 }, {});

    expect(invoke).toHaveBeenCalledWith("toast", {
      message: "Annotation updated successfully",
      type: "info",
      isWork: true,
    });
  });

  it("flags the skipped toast as work", async () => {
    await wrapper.onSkipTask(null, {});

    expect(invoke).toHaveBeenCalledWith("toast", {
      message: "Task skipped successfully",
      type: "info",
      isWork: true,
    });
  });

  it("does not flag the draft saved toast as work", () => {
    wrapper.draftToast(200);

    expect(invoke).toHaveBeenCalledWith("toast", {
      message: "Draft saved successfully",
      type: "info",
      isWork: false,
    });
  });
});
