import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { when } from "mobx";
import { destroy, types } from "mobx-state-tree";
import * as coreFlags from "@humansignal/core/lib/utils/feature-flags";
import { AppStore } from "./AppStore";
import * as DataStores from "./DataStores";
import { DynamicModel, registerModel } from "./DynamicModel";

const SAMPLE_COLUMNS = [
  {
    id: "id",
    title: "ID",
    type: "Number",
    target: "tasks",
    visibility_defaults: { explore: true, labeling: true },
  },
];

function createTestAppStore({ projectPreloaded = false, apiImpl }) {
  registerModel("tasksStore", DataStores.tasks.create(SAMPLE_COLUMNS));
  registerModel("annotationsStore", DataStores.annotations.create());

  const FinalStore = types.compose(
    AppStore,
    types.model("TestFastLoadStore", {
      taskStore: types.optional(
        types.late(() => DynamicModel.get("tasksStore")),
        {},
      ),
      annotationStore: types.optional(
        types.late(() => DynamicModel.get("annotationsStore")),
        {},
      ),
    }),
  );

  const store = FinalStore.create({
    viewsStore: { views: [], columnsRaw: SAMPLE_COLUMNS },
    project: { id: 10, title: "Demo", task_number: 5 },
    mode: "explorer",
    toolbar: "",
  });

  const apiMethods = new Proxy(
    {},
    {
      get:
        (_target, prop) =>
        (...args) =>
          apiImpl(String(prop), ...args),
    },
  );

  store._sdk = {
    projectId: 10,
    type: "dm",
    mode: "explorer",
    polling: false,
    projectPreloaded,
    settings: {},
    api: apiMethods,
    invoke: mock(),
  };
  return store;
}

describe("Data Manager fast-load progressive boot (FF_DM_FAST_LOAD)", () => {
  let store;

  afterEach(() => {
    mock.restore();
    if (store) {
      try {
        destroy(store);
      } catch {
        // ignore if already destroyed
      }
      store = null;
    }
  });

  it("keeps legacy boot (project fetch + tab refresh + blocking tasks) when FF_DM_FAST_LOAD is off", async () => {
    spyOn(coreFlags, "isActive").mockReturnValue(false);

    const calls = [];
    let resolveTasks;
    const tasksPromise = new Promise((r) => {
      resolveTasks = r;
    });
    let markTasksDispatched;
    const tasksDispatched = new Promise((r) => {
      markTasksDispatched = r;
    });

    const apiImpl = mock((method) => {
      calls.push(method);
      if (method === "project") return Promise.resolve({ id: 10, title: "Demo", task_number: 5 });
      if (method === "tabs") return Promise.resolve([{ id: 1, data: { title: "Default" } }]);
      if (method === "tab") return Promise.resolve({ id: 1, data: { title: "Default" } });
      if (method === "tasks") {
        markTasksDispatched();
        return tasksPromise;
      }
      return Promise.resolve({});
    });

    store = createTestAppStore({ projectPreloaded: true, apiImpl });
    const bootPromise = store.fetchData({ isLabelStream: false });

    // Wait for views + tab + tasks to be dispatched while tasks are still pending
    await tasksDispatched;
    expect(store.loading).toBe(true);
    expect(calls).toContain("project");
    expect(calls).toContain("tab");

    resolveTasks({ tasks: [{ id: 1, data: {} }], total: 1, total_annotations: 0, total_predictions: 0 });
    await bootPromise;
    expect(store.loading).toBe(false);
  });

  it("skips duplicate project & tab refresh and releases shell loading before tasks resolve when FF_DM_FAST_LOAD is on", async () => {
    spyOn(coreFlags, "isActive").mockImplementation((flag) => flag === coreFlags.FF_DM_FAST_LOAD);

    const calls = [];
    let resolveTasks;
    const tasksPromise = new Promise((r) => {
      resolveTasks = r;
    });

    const apiImpl = mock((method) => {
      calls.push(method);
      if (method === "tabs") return Promise.resolve([{ id: 1, data: { title: "Default" } }]);
      if (method === "tasks") return tasksPromise;
      return Promise.resolve({});
    });

    store = createTestAppStore({ projectPreloaded: true, apiImpl });
    await store.fetchData({ isLabelStream: false });

    // Progressive shell is ready immediately while tasks are still in flight
    expect(store.loading).toBe(false);
    expect(store.currentView?.id).toBe(1);
    expect(store.dataStore.loading).toBe(true);
    expect(calls).not.toContain("project");
    expect(calls).not.toContain("tab");
    expect(calls).toContain("tasks");

    resolveTasks({ tasks: [{ id: 1, data: {} }], total: 1, total_annotations: 0, total_predictions: 0 });
    await when(() => !store.dataStore.loading);
    expect(store.dataStore.loading).toBe(false);
    expect(store.dataStore.list.length).toBe(1);
  });
});
