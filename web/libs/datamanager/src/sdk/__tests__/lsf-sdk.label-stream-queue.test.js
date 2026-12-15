import { afterEach, describe, expect, it, mock } from "bun:test";
import { LSFWrapper } from "../lsf-sdk";

/**
 * FIT-3847: the label stream counter and the "next" arrow.
 * - The counter uses the labeling queue (queue_total / queue_done), never the reviewer queue, and the
 *   position never exceeds the total.
 * - A task served by next_task becomes the newest history entry, so ">" cannot jump to older entries.
 */
class CapturingLSF extends LSFWrapper {
  initLabelStudio(settings) {
    this.settings = settings;
  }
}

const dataManager = (project, taskStore = {}) => ({
  store: {
    project: { id: 2, instruction: "", ...project },
    users: [],
    labelingConfig: "<View></View>",
    taskStore,
  },
  hasInterface: () => false,
});

const createWrapper = (project, taskStore) =>
  new CapturingLSF(dataManager(project, taskStore), document.createElement("div"), {
    task: { id: 76, data: {}, project: 2 },
    user: { id: 1 },
    // Not a label stream here: shouldLoadNext() reads window.location, which the test DOM lacks.
    isLabelStream: false,
  });

describe("LSFWrapper label stream queue counter", () => {
  it("uses the labeling queue, not reviewer_queue_total, for a Manager or Reviewer", () => {
    const wrapper = createWrapper({ queue_total: 48, queue_done: 9, queue_left: 2, reviewer_queue_total: 3 });

    expect(wrapper.settings.queueTotal).toBe(48);
    expect(wrapper.settings.queuePosition).toBe(10);
  });

  it("never starts the position past the total", () => {
    const wrapper = createWrapper({ queue_total: 5, queue_done: 5 });

    expect(wrapper.settings.queueTotal).toBe(5);
    expect(wrapper.settings.queuePosition).toBe(5);
  });

  it("ignores the review queue's queue_left when nothing is labeled yet", () => {
    // LSE sends queue_left = reviewer_queue_left; mixing it with queue_total gave "9 of 10"
    const wrapper = createWrapper({ queue_total: 10, queue_done: 0, queue_left: 2, reviewer_queue_total: 3 });

    expect(wrapper.settings.queueTotal).toBe(10);
    expect(wrapper.settings.queuePosition).toBe(1);
  });
});

describe("LSFWrapper label stream history", () => {
  afterEach(() => {
    mock.restore();
  });

  const setup = () => {
    const served = { id: 76 };
    const taskStore = {
      loadNextTask: mock(() => Promise.resolve(served)),
      loadTask: mock((id) => Promise.resolve({ id })),
    };
    const wrapper = createWrapper({ queue_total: 48, queue_done: 9 }, taskStore);
    const calls = [];

    wrapper.lsf = {
      setFlags: mock(),
      moveTaskToHistoryEnd: mock((id) => calls.push(["move", id])),
    };
    wrapper.withinLoadingState = mock((callback) => callback());
    wrapper.selectTask = mock((task) => {
      calls.push(["select", task.id]);
      return Promise.resolve();
    });

    return { wrapper, taskStore, calls };
  };

  it("moves the task served by next_task to the end of the history before showing it", async () => {
    const { wrapper, taskStore, calls } = setup();

    await wrapper.loadTask();

    expect(taskStore.loadNextTask).toHaveBeenCalled();
    expect(calls).toEqual([
      ["move", 76],
      ["select", 76],
    ]);
  });

  it("moves the next_task result to the end on postpone too (nextTask without an id)", async () => {
    const { wrapper, calls } = setup();
    wrapper.saveDraft = mock(() => Promise.resolve());

    await wrapper.onNextTask(undefined, undefined);

    expect(calls).toEqual([
      ["move", 76],
      ["select", 76],
    ]);
  });

  it("keeps the history order when navigating to a history entry", async () => {
    const { wrapper, taskStore, calls } = setup();
    wrapper.saveDraft = mock(() => Promise.resolve());

    await wrapper.onNextTask(38, null);

    expect(taskStore.loadTask).toHaveBeenCalledWith(38);
    expect(wrapper.lsf.moveTaskToHistoryEnd).not.toHaveBeenCalled();
    expect(calls).toEqual([["select", 38]]);
  });
});

describe("LSFWrapper Data Manager stream (FIT-3976)", () => {
  afterEach(() => {
    mock.restore();
  });

  const query = JSON.stringify({ filters: { conjunction: "and", items: [] }, ordering: [] });

  const setup = ({ scope = { query }, counts = Promise.resolve({ queue_total: 5, queue_done: 2 }) } = {}) => {
    const taskStore = { loadTaskHistory: mock(() => Promise.resolve([])) };
    const wrapper = createWrapper({ queue_total: 20, queue_done: 0 }, taskStore);
    wrapper.labelStream = true;
    wrapper.datamanager.store.labelStreamHistoryParams = scope;
    wrapper.datamanager.store.apiCall = mock(() => counts);
    wrapper.datamanager.invoke = mock();
    wrapper.loadUserLabels = mock(() => Promise.resolve());
    wrapper.loadTask = mock(() => Promise.resolve());
    wrapper.setLoading = mock();
    const lsf = { setHydrated: mock(), setTaskHistory: mock(), setQueueCounts: mock(), queuePosition: 1, task: null };
    return { wrapper, taskStore, lsf };
  };

  it("reads the history and the counter with the stream's filters", async () => {
    const { wrapper, taskStore, lsf } = setup();

    await wrapper.onLabelStudioLoad(lsf);
    await Promise.resolve();

    expect(taskStore.loadTaskHistory).toHaveBeenCalledWith({ projectId: 2, query });
    expect(wrapper.datamanager.store.apiCall.mock.calls[0].slice(0, 2)).toEqual([
      "labelStreamCounts",
      { projectId: 2, query },
    ]);
    expect(lsf.setQueueCounts).toHaveBeenCalledWith(5, 2);
  });

  it("adds tasks submitted while the counter was loading", async () => {
    let resolveCounts;
    const counts = new Promise((resolve) => {
      resolveCounts = resolve;
    });
    const { wrapper, lsf } = setup({ counts });

    await wrapper.onLabelStudioLoad(lsf);
    lsf.queuePosition = 3; // two submits before the counter arrived
    resolveCounts({ queue_total: 5, queue_done: 1 });
    await counts;
    await Promise.resolve();

    expect(lsf.setQueueCounts).toHaveBeenCalledWith(5, 3);
  });

  it("keeps the project counter for a whole-project stream", async () => {
    const { wrapper, taskStore, lsf } = setup({ scope: {} });

    await wrapper.onLabelStudioLoad(lsf);

    expect(taskStore.loadTaskHistory).toHaveBeenCalledWith({ projectId: 2 });
    expect(wrapper.datamanager.store.apiCall).not.toHaveBeenCalled();
    expect(lsf.setQueueCounts).not.toHaveBeenCalled();
  });

  it("keeps the project counter when the counter request fails", async () => {
    const { wrapper, lsf } = setup({ counts: Promise.resolve({ error: "boom" }) });

    await wrapper.onLabelStudioLoad(lsf);
    await Promise.resolve();

    expect(lsf.setQueueCounts).not.toHaveBeenCalled();
  });
});
