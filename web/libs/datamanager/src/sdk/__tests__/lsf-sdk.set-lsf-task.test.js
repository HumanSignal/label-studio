import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { FF_FIT_1304_STRICT_OVERLAP } from "../../utils/feature-flags";
import { LSFWrapper } from "../lsf-sdk";

/**
 * FIT-3936: a task opened by URL is presented by AppStore.setTask calling setLSFTask(task) directly,
 * without selectTask(). The wrapper's own copy (this.task) can be missing or point at another task,
 * so setLSFTask must present the task it was given.
 */
describe("LSFWrapper.setLSFTask uses the task it is given (FIT-3936)", () => {
  let wrapper;
  let previousSettings;

  const createWrapper = () => {
    const instance = Object.create(LSFWrapper.prototype);
    instance.lsf = {
      task: undefined,
      resetState: mock(() => {}),
      resetAnnotationStore: mock(() => {}),
      toggleInterface: mock(() => {}),
      setFlags: mock(() => {}),
      assignTask: mock(() => {}),
      initializeStore: mock(() => {}),
      setHydrated: mock(() => {}),
    };
    instance.datamanager = { invoke: mock(() => {}) };
    instance._hydrateStubAnnotationSeq = 0;
    instance.setLoading = mock(() => {});
    instance.setAnnotation = mock(() => Promise.resolve());
    instance.showOverlapReachedMessage = mock(() => {});
    return instance;
  };

  beforeEach(() => {
    previousSettings = window.APP_SETTINGS;
    window.APP_SETTINGS = { ...(previousSettings ?? {}), feature_flags: { [FF_FIT_1304_STRICT_OVERLAP]: true } };
    wrapper = createWrapper();
  });

  afterEach(() => {
    window.APP_SETTINGS = previousSettings;
  });

  it("presents the task when the wrapper's copy is missing", async () => {
    wrapper.task = undefined;
    const task = { id: 42, data: {}, allow_postpone: false, overlap_reached: true, overlap_reached_message: "Full" };

    await wrapper.setLSFTask(task, undefined, undefined, false);

    expect(wrapper.task).toBe(task);
    expect(wrapper.lsf.assignTask).toHaveBeenCalledWith(task);
    expect(wrapper.lsf.toggleInterface).toHaveBeenCalledWith("postpone", false);
    expect(wrapper.overlapReached).toBe(true);
    expect(wrapper.overlapReachedMessage).toBe("Full");
    expect(wrapper.lsf.setHydrated).toHaveBeenLastCalledWith(true);
  });

  it("reads postpone and overlap state from the given task, not a stale copy of another task", async () => {
    wrapper.task = { id: 7, data: {}, allow_postpone: false, overlap_reached: true };
    const task = { id: 42, data: {}, allow_postpone: true, overlap_reached: false };

    await wrapper.setLSFTask(task, undefined, undefined, false);

    expect(wrapper.task).toBe(task);
    expect(wrapper.lsf.toggleInterface).toHaveBeenCalledWith("postpone", true);
    expect(wrapper.overlapReached).toBe(false);
  });
});
