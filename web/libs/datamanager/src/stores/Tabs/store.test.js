import { destroy, getSnapshot, isAlive, unprotect } from "mobx-state-tree";
import { mock, describe, it, expect, afterEach, beforeEach, spyOn } from "bun:test";
import { types } from "mobx-state-tree";
import { TabStore, dataCleanup } from "./store";
import { History } from "../../utils/history";
import { DataStore, DataStoreItem } from "../../mixins/DataStore";
import * as coreFf from "@humansignal/core/lib/utils/feature-flags";
import { FF_PROJECT_DM_COLUMN_DEFAULTS } from "@humansignal/core/lib/utils/feature-flags";

const RootStore = types
  .model({
    viewsStore: types.optional(TabStore, {}),
    apiVersion: 2,
    project: types.optional(types.model({ id: types.number }), { id: 1 }),
    SDK: types.optional(types.frozen(), { hasInterface: () => false, invoke: () => {} }),
    dataStore: types.optional(
      types.model({}).actions(() => ({
        clear() {},
        reload() {
          return Promise.resolve();
        },
      })),
      {},
    ),
  })
  .actions((self) => ({
    apiCall(_method, _params, _body) {
      return Promise.resolve(self._apiResult ?? { id: 100, title: "New Tab 2" });
    },
    unsetSelection() {},
  }));

describe("TabStore setSelected view refresh (FIT-2914)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("starts the task reload before the selected-view request resolves", async () => {
    History.navigate = mock(() => {});
    const order = [];
    let resolveTab;
    const tabGate = new Promise((resolve) => {
      resolveTab = resolve;
    });

    root = RootStore.create({
      viewsStore: {
        views: [{ id: 5, title: "Saved", saved: true, key: "saved-key" }],
      },
    });
    root.apiCall = (method) => {
      if (method === "tab") {
        order.push("tab-start");
        return tabGate.then((value) => {
          order.push("tab-end");
          return value;
        });
      }
      return Promise.resolve({});
    };
    root.dataStore.reload = () => {
      order.push("tasks");
      return Promise.resolve();
    };

    const pending = root.viewsStore.setSelected(5);
    await Promise.resolve();
    await Promise.resolve();

    expect(order[0]).toBe("tasks");
    expect(order).not.toContain("tab-end");

    resolveTab({ id: 5, title: "Saved" });
    await pending;
    expect(order).toEqual(["tasks", "tab-start", "tab-end"]);
  });

  it("reloads tasks again when the selected-view payload has different filters than the list", async () => {
    History.navigate = mock(() => {});
    const reloads = [];

    root = RootStore.create({
      viewsStore: {
        columnsRaw: [
          {
            id: "id",
            title: "ID",
            type: "Number",
            target: "tasks",
            visibility_defaults: { filter: true },
          },
        ],
        views: [{ id: 5, title: "Saved", saved: true, key: "saved-key" }],
      },
    });
    root.viewsStore.fetchColumns();
    root.apiCall = (method) => {
      if (method === "tab") {
        return Promise.resolve({
          id: 5,
          title: "Saved",
          data: {
            filters: {
              conjunction: "and",
              items: [{ filter: "filter:tasks:id", operator: "equal", value: 9 }],
            },
          },
        });
      }
      return Promise.resolve({});
    };
    root.dataStore.reload = () => {
      reloads.push(root.viewsStore.selected?.query);
      return Promise.resolve();
    };

    await root.viewsStore.setSelected(5);

    expect(reloads).toHaveLength(2);
    expect(reloads[0]).not.toBe(reloads[1]);
    expect(root.viewsStore.selected.filters).toHaveLength(1);
  });
});

describe("TabStore setSelected after the store is destroyed", () => {
  // Navigating away (e.g. "Go to setup" from Label All Tasks) destroys the
  // Data Manager store while setSelected is still waiting on its requests.
  // A dead MST node has no parent, so getRoot(node) is the node itself and
  // getRoot(...).SDK is undefined: resuming must not touch the dead tree.
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  const setup = () => {
    History.navigate = mock(() => {});
    const invoke = mock(() => {});
    const root = RootStore.create({
      SDK: { hasInterface: () => false, invoke },
      viewsStore: {
        views: [{ id: 5, title: "Saved", saved: true, key: "saved-key" }],
      },
    });
    const tab = deferred();
    const tasks = deferred();
    root.apiCall = (method) => (method === "tab" ? tab.promise : Promise.resolve({}));
    root.dataStore.reload = () => tasks.promise;
    return { root, invoke, tab, tasks };
  };

  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };

  it("does not invoke SDK events once the tree is destroyed mid-refresh", async () => {
    const { root, invoke, tab, tasks } = setup();
    const view = root.viewsStore.views[0];

    const pending = root.viewsStore.setSelected(5);
    await flush();
    invoke.mockClear();

    destroy(root);
    expect(isAlive(view)).toBe(false);

    tasks.resolve();
    tab.resolve({ id: 5, title: "Saved" });

    await expect(pending).resolves.toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("does not invoke SDK events when the tree dies after the view refresh", async () => {
    const { root, invoke, tab, tasks } = setup();

    const pending = root.viewsStore.setSelected(5);
    await flush();
    tab.resolve({ id: 5, title: "Saved" });
    await flush();
    invoke.mockClear();

    destroy(root);
    tasks.resolve();

    await expect(pending).resolves.toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("does not invoke a selection change event on a dead selection", () => {
    const { root, invoke } = setup();
    const selection = root.viewsStore.views[0].selected;
    invoke.mockClear();

    destroy(root);

    expect(() => selection._invokeChangeEvent()).not.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("TabStore createSnapshot / saveView (BROS-1491)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("assigns unique temporary ids when adding a tab alongside persisted and virtual tabs", () => {
    root = RootStore.create({
      viewsStore: {
        views: [
          { id: 237846, title: "Default", saved: true, key: "default-key" },
          { id: -1, title: "Virtual", virtual: true, saved: false, key: "virtual-key" },
        ],
      },
    });

    const { snapshot } = root.viewsStore.createSnapshot({});

    expect(snapshot.id).not.toBe(237846);
    expect(snapshot.id).not.toBe(-1);
    expect(root.viewsStore.views.every((v) => v.id !== snapshot.id)).toBe(true);
  });

  it("does not duplicate persisted tab ids after saveView returns an existing server id", async () => {
    root = RootStore.create({
      viewsStore: {
        views: [
          { id: 237846, title: "Default", saved: true, key: "default-key" },
          { id: -1, title: "Virtual", virtual: true, saved: false, key: "virtual-key" },
          { id: -2, title: "New Tab 2", saved: false, key: "new-tab-key" },
        ],
      },
    });
    root.apiCall = mock(async () => ({ id: 237846, title: "New Tab 2" }));

    const tempView = root.viewsStore.views[2];
    await root.viewsStore.saveView(tempView);

    const ids = root.viewsStore.views.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id === 237846)).toHaveLength(1);
    expect(root.viewsStore.selected?.id).toBe(237846);
  });

  it("shows a toast when saving a tab is rejected", async () => {
    const toasts = [];
    root = RootStore.create({
      viewsStore: {
        views: [{ id: 11, title: "Tab", saved: true, key: "tab-key" }],
      },
      SDK: {
        hasInterface: () => false,
        invoke: (name, payload) => {
          if (name === "toast") toasts.push(payload);
        },
      },
    });
    root.apiCall = mock(async () => ({
      error: true,
      response: {
        detail:
          "This tab could not be saved because it filters or sorts by a column that is not available for your role.",
      },
    }));

    await root.viewsStore.saveView(root.viewsStore.views[0], { reload: false });

    expect(toasts).toEqual([
      {
        message:
          "This tab could not be saved because it filters or sorts by a column that is not available for your role.",
        type: "error",
      },
    ]);
  });

  it("toasts once when the selected tab sorts by a column that is not in the catalog", () => {
    const toasts = [];
    root = RootStore.create({
      project: { id: 42 },
      viewsStore: {
        selected: 77,
        columnsRaw: [{ id: "id", title: "ID", type: "Number", target: "tasks" }],
        views: [{ id: 77, title: "Tab", saved: true, key: "sort-tab", ordering: ["tasks:agreement"] }],
      },
      SDK: {
        projectId: 42,
        hasInterface: () => false,
        invoke: (name, payload) => {
          if (name === "toast") toasts.push(payload);
        },
      },
    });

    root.viewsStore.fetchColumns();
    root.viewsStore.fetchColumns();

    expect(toasts).toEqual([
      {
        message: "This tab is sorted by a column you can't see, so that sort isn't applied.",
        type: "info",
      },
    ]);
    expect(root.viewsStore.orderingNoticesShown.has("42_77")).toBe(true);
    expect(root.viewsStore.selected.ordering).toEqual(["tasks:agreement"]);
    expect(root.viewsStore.selected.currentOrder).toBeNull();
  });

  it("clears denied filters from a virtual tab and toasts once", async () => {
    const toasts = [];
    History.navigate = mock(() => {});
    root = RootStore.create({
      project: { id: 42 },
      viewsStore: {
        columnsRaw: [{ id: "id", title: "ID", type: "Number", target: "tasks" }],
      },
      SDK: {
        projectId: 42,
        hasInterface: () => false,
        invoke: (name, payload) => {
          if (name === "toast") toasts.push(payload);
        },
      },
    });
    root.viewsStore.fetchColumns();

    await root.viewsStore.addView(
      {
        virtual: true,
        projectId: 42,
        title: "Virtual",
        filters: {
          conjunction: "and",
          items: [
            { filter: "filter:tasks:id", operator: "equal", value: 1 },
            { filter: "filter:tasks:agreement", operator: "equal", value: 0.5 },
          ],
        },
      },
      { autosave: false, autoselect: false },
    );

    const view = root.viewsStore.views[0];
    expect(view.virtual).toBe(true);
    expect(view.filters.map((f) => f.filter.id)).toEqual(["filter:tasks:id"]);
    expect(toasts).toEqual([
      {
        message: "One or more of your filters was removed as it can no longer be applied",
        type: "info",
      },
    ]);

    // Rebuilding the catalog must not re-toast for the same virtual tab.
    root.viewsStore.fetchColumns();
    expect(toasts).toHaveLength(1);
    expect(root.viewsStore.filterNoticesShown.has(`42_${view.id}`)).toBe(true);
  });

  it("persists a cleared virtual-tab filter so refresh does not toast again", async () => {
    const storageData = {
      "virtual-tab-42": JSON.stringify({
        title: "Virtual",
        filters: {
          conjunction: "and",
          items: [
            { filter: "filter:tasks:id", operator: "equal", value: 1 },
            { filter: "filter:tasks:agreement", operator: "equal", value: 0.5 },
          ],
        },
      }),
    };
    const storage = {
      getItem: (key) => (key in storageData ? storageData[key] : null),
      setItem: (key, value) => {
        storageData[key] = String(value);
      },
      removeItem: (key) => {
        delete storageData[key];
      },
    };
    const originalLocalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });

    const navigated = [];
    History.navigate = mock((params) => navigated.push(params));

    const createStore = (toasts) => {
      const store = RootStore.create({
        project: { id: 42 },
        viewsStore: {
          columnsRaw: [{ id: "id", title: "ID", type: "Number", target: "tasks" }],
        },
        SDK: {
          projectId: 42,
          hasInterface: () => false,
          invoke: (name, payload) => {
            if (name === "toast") toasts.push(payload);
          },
        },
      });
      store.viewsStore.fetchColumns();
      return store;
    };

    const toasts = [];
    try {
      root = createStore(toasts);
      await root.viewsStore.addView({ virtual: true, projectId: 42 }, { autosave: false, autoselect: false });

      const view = root.viewsStore.views[0];
      expect(view.filters.map((f) => f.filter.id)).toEqual(["filter:tasks:id"]);
      expect(toasts).toEqual([
        {
          message: "One or more of your filters was removed as it can no longer be applied",
          type: "info",
        },
      ]);
      const storedFilters = JSON.parse(storageData["virtual-tab-42"]).filters.items.map((item) => item.filter);
      expect(storedFilters).toEqual(["filter:tasks:id"]);
      expect(navigated.length).toBeGreaterThan(0);

      const refreshedTab = navigated.at(-1).tab;
      const urlFilters = root.viewsStore.snapshotFromUrl(refreshedTab).filters.items.map((item) => item.filter);
      expect(urlFilters).toEqual(["filter:tasks:id"]);

      destroy(root);
      root = null;

      const secondToasts = [];
      root = createStore(secondToasts);
      await root.viewsStore.addView(
        { virtual: true, projectId: 42, tab: refreshedTab },
        { autosave: false, autoselect: false },
      );

      expect(secondToasts).toEqual([]);
      expect(root.viewsStore.views[0].filters.map((f) => f.filter.id)).toEqual(["filter:tasks:id"]);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalLocalStorage });
    }
  });

  it("strips denied virtual filters before reload sends the tasks query", async () => {
    History.navigate = mock(() => {});
    const toasts = [];
    const reloadQueries = [];
    // Unique project id avoids virtual-tab localStorage leftovers from sibling tests.
    const projectId = 285001;
    localStorage.removeItem(`virtual-tab-${projectId}`);

    root = RootStore.create({
      project: { id: projectId },
      viewsStore: {
        columnsRaw: [
          { id: "id", title: "ID", type: "Number", target: "tasks", visibility_defaults: { filter: true } },
          {
            id: "total_annotations",
            title: "Annotations",
            type: "Number",
            target: "tasks",
            visibility_defaults: { filter: true },
          },
        ],
      },
      SDK: {
        projectId,
        hasInterface: () => false,
        invoke: (name, payload) => {
          if (name === "toast") toasts.push(payload);
        },
      },
    });
    root.viewsStore.fetchColumns();
    expect(root.viewsStore.availableFilters.map((f) => f.id)).toEqual([
      "filter:tasks:id",
      "filter:tasks:total_annotations",
    ]);

    await root.viewsStore.addView(
      {
        virtual: true,
        projectId,
        title: "Virtual",
        filters: {
          conjunction: "and",
          items: [
            { filter: "filter:tasks:id", operator: "equal", value: 1 },
            { filter: "filter:tasks:total_annotations", operator: "equal", value: 2 },
          ],
        },
      },
      { autosave: false, autoselect: false },
    );

    const view = root.viewsStore.views[0];
    expect(view.filters.map((f) => f.filter.id)).toEqual(["filter:tasks:id", "filter:tasks:total_annotations"]);

    // Shrink the role catalog without going through fetchColumns' clear loop so the
    // denied filter remains on the view until reload (the RefreshButton gap).
    unprotect(root);
    const deniedType = root.viewsStore.availableFilters.find((f) => f.id === "filter:tasks:total_annotations");
    root.viewsStore.availableFilters.remove(deniedType);

    root.dataStore.reload = ({ query } = {}) => {
      reloadQueries.push(query);
      return Promise.resolve();
    };

    await view.reload({ interaction: "refresh" });

    expect(view.filters.map((f) => f.filter.id)).toEqual(["filter:tasks:id"]);
    expect(reloadQueries).toHaveLength(1);
    const sent = JSON.parse(reloadQueries[0]);
    expect(sent.filters.items.map((item) => item.filter)).toEqual(["filter:tasks:id"]);
    expect(toasts).toEqual([
      {
        message: "One or more of your filters was removed as it can no longer be applied",
        type: "info",
      },
    ]);
  });

  it("hides denied filters from saved-tab client state without a removal toast", () => {
    const toasts = [];
    root = RootStore.create({
      project: { id: 42 },
      viewsStore: {
        selected: 77,
        columnsRaw: [{ id: "id", title: "ID", type: "Number", target: "tasks" }],
        views: [
          {
            id: 77,
            title: "Shared",
            saved: true,
            key: "shared-tab",
            filters: [{ filter: "filter:tasks:id", operator: "equal", value: 1 }],
          },
        ],
      },
      SDK: {
        projectId: 42,
        hasInterface: () => false,
        invoke: (name, payload) => {
          if (name === "toast") toasts.push(payload);
        },
      },
    });

    root.viewsStore.fetchColumns();

    const cleaned = dataCleanup(
      {
        id: 77,
        data: {
          filters: {
            conjunction: "and",
            items: [
              { filter: "filter:tasks:id", operator: "equal", value: 1 },
              { filter: "filter:tasks:agreement", operator: "equal", value: 0.5 },
            ],
          },
        },
      },
      root.viewsStore.columns,
    );

    expect(cleaned.data.filters.items).toEqual([{ filter: "filter:tasks:id", operator: "equal", value: 1 }]);
    expect(toasts.filter((t) => t.message?.includes("filters was removed"))).toEqual([]);
    expect(root.viewsStore.selected.filters).toHaveLength(1);
  });

  it("addView after persisted and virtual tabs keeps all ids unique", async () => {
    History.navigate = mock(() => {});

    root = RootStore.create({
      viewsStore: {
        views: [
          { id: 237846, title: "Default", saved: true, key: "default-key" },
          { id: -1, title: "Virtual", virtual: true, saved: false, key: "virtual-key" },
        ],
        selected: 237846,
      },
    });

    let nextServerId = 900;
    root.apiCall = mock(async () => {
      nextServerId += 1;
      return { id: nextServerId, title: "New Tab 2" };
    });

    await root.viewsStore.addView({ reload: false });

    const ids = root.viewsStore.views.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(root.viewsStore.selected).toBeDefined();
  });
});

describe("hidden filter-only columns in Columns picker (FIT-2435)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("excludes API-hidden columns from targetColumns while keeping them filterable", () => {
    root = RootStore.create({
      viewsStore: {
        columnsRaw: [
          {
            id: "id",
            title: "ID",
            type: "Number",
            target: "tasks",
            visibility_defaults: { explore: true, filter: true },
          },
          {
            id: "skipped_by_annotator",
            title: "Skipped by Annotator",
            type: "List",
            target: "tasks",
            hidden: true,
            visibility_defaults: { explore: false, labeling: false, filter: true },
            schema: { multiple: true },
          },
          {
            id: "annotators",
            title: "Annotated by",
            type: "List",
            target: "tasks",
            visibility_defaults: { explore: true, filter: true },
            schema: { multiple: true },
          },
        ],
      },
    });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.viewsStore.views.push({ id: 1, title: "Saved", saved: true, key: "saved" });
    root.viewsStore.selected = 1;

    const view = root.viewsStore.views[0];
    const targetAliases = view.targetColumns.map((column) => column.alias);

    expect(targetAliases).toContain("id");
    expect(targetAliases).toContain("annotators");
    expect(targetAliases).not.toContain("skipped_by_annotator");
    expect(view.availableFilters.map((filter) => filter.id)).toContain("filter:tasks:skipped_by_annotator");
  });
});

describe("saved filter availability (FIT-2173)", () => {
  let root;

  const columnsRaw = [
    {
      id: "id",
      title: "ID",
      type: "Number",
      target: "tasks",
      visibility_defaults: { filter: true },
    },
    {
      id: "annotations_dimension_results",
      title: "Annotations",
      type: "List",
      target: "tasks",
      children: ["dimension_42"],
      hidden: true,
    },
    {
      id: "dimension_42",
      title: "Sentiment",
      type: "List",
      target: "tasks",
      parent: "annotations_dimension_results",
      hidden: true,
      available_for_new_filters: false,
      filter_available: false,
      unavailable_reason: "Dimension filter availability is temporarily unavailable.",
      visibility_defaults: { filter: true },
      schema: { items: [{ value: "positive", title: "positive" }], multiple: true },
    },
  ];

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  const createRootWithUnavailableFilter = () => {
    root = RootStore.create({ viewsStore: { columnsRaw } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      filters: [
        {
          filter: "filter:tasks:annotations_dimension_results.dimension_42",
          operator: "contains",
          value: ["positive"],
        },
      ],
    });
    root.viewsStore.selected = 1;
    return root.viewsStore.views[0];
  };

  it("excludes compatibility columns from Add Filter while resolving saved filters", () => {
    const view = createRootWithUnavailableFilter();

    expect(view.availableFilters.map((filter) => filter.id)).toEqual(["filter:tasks:id"]);
    expect(view.filters[0].field.id).toBe("tasks:annotations_dimension_results.dimension_42");
    expect(view.filters[0].field.filter_available).toBe(false);
  });

  it("keeps unavailable saved filters removable", () => {
    const view = createRootWithUnavailableFilter();

    view.filters[0].delete();

    expect(view.filters).toHaveLength(0);
  });

  it("does not clone an unavailable field when adding another filter", () => {
    const view = createRootWithUnavailableFilter();

    view.createFilter();

    expect(view.filters[1].filter.id).toBe("filter:tasks:id");
  });
});

describe("locking a tab preserves hidden agreement columns (FIT-2406)", () => {
  let root;

  const agreementColumnsRaw = [
    { id: "id", title: "ID", type: "Number", target: "tasks", visibility_defaults: { explore: true } },
    {
      id: "agreement",
      title: "Agreement",
      type: "Number",
      target: "tasks",
      visibility_defaults: { explore: true, labeling: false },
    },
    {
      id: "agreement_selected",
      title: "Agreement (Selected)",
      type: "AgreementSelected",
      target: "tasks",
      visibility_defaults: { explore: true, labeling: false },
    },
    {
      id: "dimension_agreement_7",
      title: "Sentiment",
      type: "Number",
      target: "tasks",
      visibility_defaults: { explore: true, labeling: false },
    },
  ];

  const hiddenAgreementIds = ["tasks:agreement", "tasks:agreement_selected", "tasks:dimension_agreement_7"];

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  /**
   * Fake backend mirroring data_manager.serializers.ViewSerializer: `data` is a JSON
   * blob echoed back on every response, and locked views only accept `columnsWidth`.
   */
  const createFakeServer = (initialData) => {
    // JSON round-trip mirrors the HTTP boundary: request/response bodies never
    // share object identity with the store's snapshots.
    const wire = (value) => JSON.parse(JSON.stringify(value));
    const state = { is_locked: false, data: wire(initialData) };

    return {
      state,
      apiCall: mock(async (method, _params, payload) => {
        const body = wire(payload?.body ?? {});

        if (method === "updateTab") {
          if ("is_locked" in body) state.is_locked = body.is_locked;
          else if (body.data && !state.is_locked) state.data = body.data;
        }

        const view = {
          id: 1,
          title: state.data.title,
          is_locked: state.is_locked,
          locked_by: state.is_locked ? { name: "Ada Manager", email: "ada@example.com" } : null,
          locked_at: state.is_locked ? "2026-08-06T00:00:00Z" : null,
          data: state.data,
        };

        return wire(method === "tabs" ? [view] : view);
      }),
    };
  };

  const createStoreWithHiddenAgreementColumns = () => {
    const server = createFakeServer({
      title: "Saved",
      hiddenColumns: { explore: [...hiddenAgreementIds], labeling: [] },
    });

    root = RootStore.create({ viewsStore: { columnsRaw: agreementColumnsRaw } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = server.apiCall;
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      hiddenColumns: { explore: [...hiddenAgreementIds], labeling: [] },
    });
    root.viewsStore.selected = 1;

    return { view: root.viewsStore.views[0], server };
  };

  const agreementColumns = (view) => view.columns.filter((column) => column.alias !== "id");

  it("keeps agreement columns hidden after the tab is locked", async () => {
    const { view } = createStoreWithHiddenAgreementColumns();

    expect(agreementColumns(view).every((column) => column.is_hidden)).toBe(true);

    await view.toggleLock();

    expect(view.isLockedByManager).toBe(true);
    expect(view.hiddenColumns.explore).toEqual(hiddenAgreementIds);
    expect(agreementColumns(view).every((column) => column.is_hidden)).toBe(true);
  });

  it("keeps agreement columns hidden when they are hidden through the picker before locking", async () => {
    const server = createFakeServer({ title: "Saved", hiddenColumns: { explore: [], labeling: [] } });

    root = RootStore.create({ viewsStore: { columnsRaw: agreementColumnsRaw } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = server.apiCall;
    root.viewsStore.views.push({ id: 1, title: "Saved", saved: true, key: "saved" });
    root.viewsStore.selected = 1;

    const view = root.viewsStore.views[0];

    for (const column of agreementColumns(view)) {
      await view.toggleColumn(column);
    }

    expect(view.hiddenColumns.explore).toEqual(hiddenAgreementIds);
    expect(server.state.data.hiddenColumns.explore).toEqual(hiddenAgreementIds);

    await view.toggleLock();

    expect(view.hiddenColumns.explore).toEqual(hiddenAgreementIds);
    expect(agreementColumns(view).every((column) => column.is_hidden)).toBe(true);
  });

  /**
   * Agreement columns are role-gated in LSE (annotators never receive them; reviewers only
   * when show_agreement_to_reviewers is on) and dimension columns come and go with the
   * project's dimensions. A session that cannot see those columns must still round-trip
   * their hidden state, otherwise it prunes the list and the next save erases the
   * manager's configuration — which surfaces as columns reappearing once the tab is locked.
   */
  const createStoreWithoutAgreementColumns = () => {
    const server = createFakeServer({
      title: "Saved",
      hiddenColumns: { explore: [...hiddenAgreementIds], labeling: [] },
    });

    root = RootStore.create({
      viewsStore: { columnsRaw: agreementColumnsRaw.filter((column) => column.id === "id") },
    });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = server.apiCall;

    return { server };
  };

  it("preserves hidden agreement columns for sessions that cannot see them", async () => {
    createStoreWithoutAgreementColumns();

    await root.viewsStore.fetchSingleTab("1", {});

    expect(root.viewsStore.selected.hiddenColumns.explore).toEqual(hiddenAgreementIds);
  });

  it("does not erase hidden agreement columns when such a session saves the view", async () => {
    const { server } = createStoreWithoutAgreementColumns();

    await root.viewsStore.fetchSingleTab("1", {});
    const view = root.viewsStore.selected;

    view.setColumnWidth("tasks:id", 120);
    await view.save({ reload: false });

    expect(server.state.data.hiddenColumns.explore).toEqual(hiddenAgreementIds);
  });

  it("still drops compatibility filter columns from the hidden list", async () => {
    const server = createFakeServer({
      title: "Saved",
      hiddenColumns: { explore: ["tasks:annotations_results_json", "tasks:agreement"], labeling: [] },
    });

    root = RootStore.create({
      viewsStore: {
        columnsRaw: [
          ...agreementColumnsRaw,
          { id: "annotations_results_json", title: "Annotations JSON", type: "String", target: "tasks" },
        ],
      },
    });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = server.apiCall;

    await root.viewsStore.fetchSingleTab("1", {});

    expect(root.viewsStore.selected.hiddenColumns.explore).toEqual(["tasks:agreement"]);
  });
});

describe("multiselect filter validation (FIT-2253)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  const setupAnnotatorsFilter = (apiCall, value = [1]) => {
    root = RootStore.create({
      viewsStore: {
        columnsRaw: [
          {
            id: "annotators",
            title: "Annotators",
            type: "List",
            target: "tasks",
            schema: { multiple: true },
            visibility_defaults: { filter: true },
          },
        ],
      },
    });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = apiCall;
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      filters: [{ filter: "filter:tasks:annotators", operator: "contains", value }],
    });
    root.viewsStore.selected = 1;
    return root.viewsStore.views[0].filters[0];
  };

  it("persists clearing a root multiselect by omitting the invalid filter", async () => {
    const apiCall = mock(async () => ({ id: 1, title: "Saved" }));
    const filter = setupAnnotatorsFilter(apiCall);

    expect(filter.schema?.multiple).toBe(true);
    apiCall.mockClear();
    filter.setValue([]);
    expect(root.viewsStore.views[0].serializedFilters).toEqual([]);
    await filter.save(true);

    expect(filter.isValidFilter).toBe(false);
    expect(apiCall).toHaveBeenCalled();
  });

  it("persists clearing a child multiselect while retaining its parent", async () => {
    const apiCall = mock(async () => ({ id: 1, title: "Saved" }));
    root = RootStore.create({
      viewsStore: {
        columnsRaw: [
          {
            id: "annotations_results",
            title: "Annotations",
            type: "List",
            target: "tasks",
            children: ["sentiment"],
            hidden: true,
          },
          {
            id: "sentiment",
            title: "Sentiment",
            type: "List",
            target: "tasks",
            parent: "annotations_results",
            child_filter: "annotators",
            schema: { items: [{ value: "positive", title: "Positive" }], multiple: true },
            visibility_defaults: { filter: true },
          },
          {
            id: "annotators",
            title: "Annotators",
            type: "List",
            target: "tasks",
            alias: "annotators",
            schema: { multiple: true },
            visibility_defaults: { filter: true },
          },
        ],
      },
    });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.apiCall = apiCall;
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      filters: [
        {
          filter: "filter:tasks:annotations_results.sentiment",
          operator: "contains",
          value: ["positive"],
          child_filter: {
            filter: "filter:tasks:annotators",
            operator: "contains",
            value: [1],
          },
        },
      ],
    });
    root.viewsStore.selected = 1;
    const parent = root.viewsStore.views[0].filters[0];
    const child = parent.child_filter;

    apiCall.mockClear();
    child.setValue([]);
    expect(root.viewsStore.views[0].serializedFilters).toHaveLength(1);
    expect(root.viewsStore.views[0].serializedFilters[0].value).toEqual(["positive"]);
    expect(root.viewsStore.views[0].serializedFilters[0].child_filters).toEqual([]);
    await child.save(true);

    expect(child.isValidFilter).toBe(false);
    expect(apiCall).toHaveBeenCalled();
  });

  it("re-saves the latest value when save() races an in-flight PATCH", async () => {
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const values = [];
    const apiCall = mock(async (method, _params, body) => {
      if (method === "updateTab") {
        values.push(body?.body?.data?.filters?.items?.[0]?.value);
        if (values.length === 1) await gate;
      }
      return { id: 1, title: "Saved" };
    });
    const filter = setupAnnotatorsFilter(apiCall);

    filter.setValue([2]);
    const first = filter.save(true);
    filter.setValue([2, 3]);
    filter.save(true);
    expect(filter.pendingSave).toBe(true);

    release();
    await first;
    // Follow-up save is scheduled with setTimeout(0) after the first flow exits.
    await new Promise((resolve) => {
      const poll = () => (values.length >= 2 ? resolve() : setTimeout(poll, 0));
      setTimeout(poll, 0);
    });

    expect(filter.pendingSave).toBe(false);
    expect(values).toEqual([[2], [2, 3]]);
  });
});

describe("multiple child filters (FIT-2273)", () => {
  let root;

  const columnsRaw = [
    {
      id: "id",
      title: "ID",
      type: "Number",
      target: "tasks",
      visibility_defaults: { filter: true },
    },
    {
      id: "annotations_results",
      title: "Annotations",
      type: "List",
      target: "tasks",
      children: ["sentiment"],
      hidden: true,
    },
    {
      id: "sentiment",
      title: "Sentiment",
      type: "List",
      target: "tasks",
      parent: "annotations_results",
      allowed_child_filters: ["annotators", "ground_truth"],
      schema: { items: [{ value: "positive", title: "Positive" }], multiple: true },
      visibility_defaults: { filter: true },
    },
    {
      id: "annotators",
      title: "Annotators",
      type: "List",
      target: "tasks",
      schema: { multiple: true },
      visibility_defaults: { filter: true },
    },
    {
      id: "ground_truth",
      title: "Ground Truth",
      type: "Boolean",
      target: "tasks",
      visibility_defaults: { filter: true },
    },
  ];

  const childSnapshot = (overrides = {}) => ({
    filter: "filter:tasks:annotators",
    operator: "contains",
    value: [1],
    ...overrides,
  });

  const createView = (parentOverrides = {}) => {
    root = RootStore.create({ viewsStore: { columnsRaw } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      filters: [
        {
          filter: "filter:tasks:annotations_results.sentiment",
          operator: "contains",
          value: ["positive"],
          ...parentOverrides,
        },
      ],
    });
    root.viewsStore.selected = 1;

    return {
      view: root.viewsStore.views[0],
      parent: root.viewsStore.views[0].filters[0],
    };
  };

  const filterTypeFor = (view, alias) => view.availableFilters.find((filter) => filter.field.alias === alias);

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("retains allowed_child_filters metadata on TabColumn", () => {
    const { parent } = createView();

    expect(parent.field.allowed_child_filters).toEqual(["annotators", "ground_truth"]);
  });

  it("migrates a legacy child_filter snapshot to the child_filters array", () => {
    const { parent } = createView({ child_filter: childSnapshot() });
    const snapshot = getSnapshot(parent);

    expect(snapshot.child_filters).toHaveLength(1);
    expect(snapshot.child_filters[0]).toMatchObject(childSnapshot());
    expect("child_filter" in snapshot).toBe(false);
  });

  it("serializes applied children under child_filters", () => {
    const { view } = createView({ child_filters: [childSnapshot()] });
    const serializedParent = view.serialize().data.filters.items[0];

    expect(serializedParent.child_filters).toHaveLength(1);
    expect(serializedParent.child_filters[0]).toMatchObject(childSnapshot());
    expect("child_filter" in serializedParent).toBe(false);
  });

  it("adds multiple child lines and permits the same column more than once", () => {
    const { view, parent } = createView();
    const annotators = filterTypeFor(view, "annotators");

    view.createChildFilterForType(annotators, parent);
    view.createChildFilterForType(annotators, parent);

    expect(parent.child_filters).toHaveLength(2);
    expect(parent.child_filters.map((child) => child.field.alias)).toEqual(["annotators", "annotators"]);
  });

  it("removes one child without deleting its parent or sibling", () => {
    const { view, parent } = createView();
    const first = view.createChildFilterForType(filterTypeFor(view, "annotators"), parent);
    const second = view.createChildFilterForType(filterTypeFor(view, "ground_truth"), parent);
    const secondId = second.id;

    first.delete();

    expect(isAlive(parent)).toBe(true);
    expect(view.filters).toHaveLength(1);
    expect(parent.child_filters).toHaveLength(1);
    expect(parent.child_filters[0].id).toBe(secondId);
  });

  it("does not resurrect a legacy default after the final child is removed and rehydrated", () => {
    const legacyColumns = columnsRaw.map((column) =>
      column.id === "sentiment" ? { ...column, child_filter: "annotators" } : column,
    );
    root = RootStore.create({ viewsStore: { columnsRaw: legacyColumns } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.viewsStore.views.push({
      id: 1,
      title: "Saved",
      saved: true,
      key: "saved",
      filters: [
        {
          filter: "filter:tasks:annotations_results.sentiment",
          operator: "contains",
          value: ["positive"],
          child_filters: [childSnapshot()],
        },
      ],
    });
    const view = root.viewsStore.views[0];
    const parent = view.filters[0];

    destroy(parent.child_filters[0]);
    const serializedParent = view.serializedFilters[0];
    expect(serializedParent.child_filters).toEqual([]);

    destroy(root);
    root = RootStore.create({ viewsStore: { columnsRaw: legacyColumns } });
    root.viewsStore.fetchColumns();
    unprotect(root);
    root.viewsStore.views.push({
      id: 1,
      title: "Reloaded",
      saved: true,
      key: "reloaded",
      filters: [serializedParent],
    });

    expect(root.viewsStore.views[0].filters[0].child_filters).toHaveLength(0);
  });

  it("clears all children when the root column changes", () => {
    const { view, parent } = createView();

    view.createChildFilterForType(filterTypeFor(view, "annotators"), parent);
    view.createChildFilterForType(filterTypeFor(view, "ground_truth"), parent);
    parent.setFilter(filterTypeFor(view, "id").id, false);

    expect(parent.field.alias).toBe("id");
    expect(parent.child_filters).toHaveLength(0);
  });

  it("omits an invalid child while preserving valid siblings during serialization", () => {
    const { view, parent } = createView();
    const annotators = filterTypeFor(view, "annotators");
    const validChild = view.createChildFilterForType(annotators, parent);
    const invalidChild = view.createChildFilterForType(filterTypeFor(view, "annotators"), parent);

    validChild.setValue([1]);
    invalidChild.setValue([]);

    const serializedParent = view.serializedFilters[0];

    expect(serializedParent.child_filters).toHaveLength(1);
    expect(serializedParent.child_filters[0]).toMatchObject({
      filter: "filter:tasks:annotators",
      value: [1],
    });
  });
});

describe("tab switch loading (FIT-2376)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("marks dataStore loading on tab switch so EmptyState does not flash while tasks reload", async () => {
    History.navigate = mock(() => {});

    const Item = types.compose(
      "Fit2376Item",
      DataStoreItem,
      types.model({
        id: types.identifierNumber,
      }),
    );
    const TasksStore = DataStore("Fit2376TasksStore", {
      listItemType: Item,
      apiMethod: "tasks",
    });

    const LoadingAwareRoot = types
      .model({
        viewsStore: types.optional(TabStore, {}),
        apiVersion: 2,
        project: types.optional(types.model({ id: types.number, task_count: types.optional(types.number, 0) }), {
          id: 1,
          task_count: 5,
        }),
        SDK: types.optional(types.frozen(), { hasInterface: () => false, invoke: () => {} }),
        API: types.optional(types.frozen(), { getSettingsByMethodName: () => ({}) }),
        dataStore: types.optional(TasksStore, {}),
      })
      .actions((_self) => ({
        apiCall(method) {
          if (method === "tab") {
            return Promise.resolve({ id: 2, title: "Tab B", data: {} });
          }
          if (method === "tasks") {
            return Promise.resolve({ total: 5, tasks: [{ id: 10 }, { id: 11 }], isCanceled: false });
          }
          return Promise.resolve({ id: 100, title: "New Tab" });
        },
        unsetSelection() {},
      }));

    root = LoadingAwareRoot.create({
      viewsStore: {
        views: [
          { id: 1, title: "Tab A", saved: true, key: "tab-a" },
          { id: 2, title: "Tab B", saved: true, key: "tab-b" },
        ],
        selected: 1,
      },
      dataStore: {
        list: [{ id: 10 }, { id: 11 }],
        total: 5,
        loading: false,
      },
      project: { id: 1, task_count: 5 },
    });

    // Project has tasks; clear must set loading so Table shows Spinner not EmptyState
    expect(root.project.task_count).toBe(5);
    expect(root.dataStore.loading).toBe(false);
    expect(root.dataStore.total).toBe(5);

    const switchPromise = root.viewsStore.setSelected(2);

    // Sync portion of setSelected runs clear before the first yield (tab fetch / reload)
    expect(root.dataStore.total).toBe(0);
    expect(root.dataStore.list).toHaveLength(0);
    expect(root.dataStore.loading).toBe(true);

    await switchPromise;
  });
});

describe("dataCleanup columnOrder (FIT-2882)", () => {
  it("keeps select and show-source while dropping unknown catalog column ids", () => {
    const columns = [
      { id: "tasks:id", isFilterOnlyColumn: false },
      { id: "tasks:data.text", isFilterOnlyColumn: false },
    ];
    const result = dataCleanup(
      {
        id: 1,
        data: {
          columnOrder: {
            select: 0,
            "tasks:id": 1,
            "tasks:unknown": 2,
            "show-source": 3,
            "tasks:data.text": 4,
          },
        },
      },
      columns,
    );

    expect(result.data.columnOrder).toEqual({
      select: 0,
      "tasks:id": 1,
      "show-source": 3,
      "tasks:data.text": 4,
    });
  });

  it("drops annotation-results filter-only columns from columnOrder", () => {
    const columns = [
      { id: "tasks:id", isFilterOnlyColumn: false },
      { id: "tasks:annotations_results_json", isFilterOnlyColumn: true },
    ];
    const result = dataCleanup(
      {
        id: 1,
        data: {
          columnOrder: {
            select: 0,
            "tasks:id": 1,
            "tasks:annotations_results_json": 2,
          },
        },
      },
      columns,
    );

    expect(result.data.columnOrder).toEqual({
      select: 0,
      "tasks:id": 1,
    });
  });
});

describe("TabStore project column defaults (FIT-2846)", () => {
  let root;
  let isActiveSpy;

  const ProjectRoot = types
    .model({
      viewsStore: types.optional(TabStore, {}),
      apiVersion: 2,
      project: types.optional(
        types.model({
          id: types.number,
          dm_column_defaults: types.frozen(),
        }),
        { id: 1, dm_column_defaults: null },
      ),
      SDK: types.optional(types.frozen(), {
        hasInterface: () => false,
        invoke: () => {},
        role: "OWNER",
      }),
      dataStore: types.optional(
        types.model({}).actions(() => ({
          clear() {},
          reload() {
            return Promise.resolve();
          },
        })),
        {},
      ),
    })
    .actions((self) => ({
      apiCall(_method, _params, _body) {
        return Promise.resolve(self._apiResult ?? { id: 100, title: "New Tab 2" });
      },
      unsetSelection() {},
    }));

  const columnsRaw = [
    { id: "id", title: "ID", target: "tasks", type: "Number", visibility_defaults: { explore: true } },
    {
      id: "data",
      title: "Data",
      target: "tasks",
      children: ["text"],
      visibility_defaults: { explore: true },
    },
    {
      id: "text",
      title: "text",
      target: "tasks",
      parent: "data",
      type: "String",
      visibility_defaults: { explore: true },
    },
    {
      id: "agreement",
      title: "Agreement",
      target: "tasks",
      type: "Number",
      visibility_defaults: { explore: false },
    },
  ];

  const exploreDefaults = {
    order: ["data.text", "id", "agreement"],
    visible: {
      OW: ["id", "data.text"],
      AD: ["id", "data.text"],
      MA: ["id", "data.text"],
      AN: ["id", "data.text"],
      RE: ["id", "data.text"],
    },
  };

  beforeEach(() => {
    isActiveSpy = spyOn(coreFf, "isActive").mockImplementation((flag) => flag === FF_PROJECT_DM_COLUMN_DEFAULTS);
  });

  afterEach(() => {
    isActiveSpy?.mockRestore();
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("createDefaultView seeds hiddenColumns and columnOrder from project defaults", async () => {
    History.navigate = mock(() => {});
    root = ProjectRoot.create({
      project: { id: 42, dm_column_defaults: { explore: exploreDefaults, labeling: { order: [], visible: {} } } },
      viewsStore: { columnsRaw },
    });
    root.viewsStore.fetchColumns();

    await root.viewsStore.createDefaultView();

    const view = root.viewsStore.selected;
    expect(view.hiddenColumns.explore).toContain("tasks:agreement");
    expect(view.hiddenColumns.explore).not.toContain("tasks:id");
    expect(view.columnOrderSnapshot["tasks:data.text"]).toBe(1);
    expect(view.columnOrderSnapshot["tasks:id"]).toBe(2);
  });

  it("createSnapshot for a new Manager tab inherits project defaults without customization", () => {
    root = ProjectRoot.create({
      project: { id: 42, dm_column_defaults: { explore: exploreDefaults, labeling: { order: [], visible: {} } } },
      viewsStore: {
        columnsRaw,
        views: [{ id: 1, title: "Default", saved: true, key: "default-key", hiddenColumns: { explore: ["tasks:id"] } }],
      },
    });
    root.viewsStore.fetchColumns();

    const { snapshot } = root.viewsStore.createSnapshot({});

    expect(snapshot.hiddenColumns.explore).toContain("tasks:agreement");
    expect(snapshot.columnOrder["tasks:data.text"]).toBe(1);
  });

  it("createSnapshot does not overwrite URL/browser customization", () => {
    root = ProjectRoot.create({
      project: { id: 42, dm_column_defaults: { explore: exploreDefaults, labeling: { order: [], visible: {} } } },
      viewsStore: { columnsRaw },
    });
    root.viewsStore.fetchColumns();

    const { snapshot } = root.viewsStore.createSnapshot({
      hiddenColumns: { explore: ["tasks:id"], labeling: [] },
      columnOrder: { "tasks:id": 0 },
    });

    expect(snapshot.hiddenColumns.explore).toEqual(["tasks:id"]);
    expect(snapshot.columnOrder).toEqual({ "tasks:id": 0 });
  });

  it("resetColumnsToProjectDefaults restores soft defaults and is blocked when locked", async () => {
    History.navigate = mock(() => {});
    root = ProjectRoot.create({
      project: { id: 42, dm_column_defaults: { explore: exploreDefaults, labeling: { order: [], visible: {} } } },
      viewsStore: {
        columnsRaw,
        views: [
          {
            id: 1,
            title: "Custom",
            saved: true,
            key: "custom",
            hiddenColumns: { explore: ["tasks:id"], labeling: [] },
            columnOrder: { "tasks:id": 0 },
          },
        ],
        selected: 1,
      },
    });
    root.viewsStore.fetchColumns();
    const view = root.viewsStore.selected;

    // Seed personal order with this view's columns plus an unrelated key.
    const storageData = {
      "dm:columnorder": JSON.stringify({
        "tasks:id": 0,
        "tasks:data.text": 1,
        "tasks:other_project_col": 9,
      }),
    };
    const storage = {
      getItem: (key) => (key in storageData ? storageData[key] : null),
      setItem: (key, value) => {
        storageData[key] = String(value);
      },
      removeItem: (key) => {
        delete storageData[key];
      },
    };
    const originalLocalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });

    try {
      view.resetColumnsToProjectDefaults();
      expect(view.hiddenColumns.explore).toContain("tasks:agreement");
      expect(view.hiddenColumns.explore).not.toContain("tasks:id");
      expect(view.columnOrderSnapshot["tasks:data.text"]).toBe(1);
      // Scoped clear: this view's columns removed; unrelated personal prefs kept.
      expect(JSON.parse(storageData["dm:columnorder"])).toEqual({ "tasks:other_project_col": 9 });
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalLocalStorage });
    }

    const lockedRoot = ProjectRoot.create({
      project: { id: 42, dm_column_defaults: { explore: exploreDefaults, labeling: { order: [], visible: {} } } },
      viewsStore: {
        columnsRaw,
        views: [
          {
            id: 2,
            title: "Locked",
            saved: true,
            key: "locked",
            is_locked: true,
            hiddenColumns: { explore: ["tasks:id"], labeling: [] },
            columnOrder: { "tasks:id": 0 },
          },
        ],
        selected: 2,
      },
    });
    lockedRoot.viewsStore.fetchColumns();
    const lockedView = lockedRoot.viewsStore.selected;
    const before = getSnapshot(lockedView.hiddenColumns);
    const result = lockedView.resetColumnsToProjectDefaults();
    expect(result).toBe(false);
    expect(getSnapshot(lockedView.hiddenColumns)).toEqual(before);
    destroy(lockedRoot);
  });

  it("resetColumnsToProjectDefaults restores per-dimension agreement columns from soft defaults", () => {
    History.navigate = mock(() => {});
    const dimColumnsRaw = [
      ...columnsRaw,
      {
        id: "dimension_agreement_7",
        title: "label",
        target: "tasks",
        type: "Number",
        visibility_defaults: { explore: true },
      },
      {
        id: "dimension_agreement_9",
        title: "choices",
        target: "tasks",
        type: "Number",
        visibility_defaults: { explore: true },
      },
    ];
    const dimExploreDefaults = {
      order: ["id", "dimension_agreement_7", "agreement", "dimension_agreement_9"],
      visible: {
        OW: ["id", "dimension_agreement_7"],
        AD: ["id", "dimension_agreement_7"],
        MA: ["id", "dimension_agreement_7"],
        AN: ["id", "dimension_agreement_7"],
        RE: ["id", "dimension_agreement_7"],
      },
    };

    root = ProjectRoot.create({
      project: {
        id: 42,
        dm_column_defaults: { explore: dimExploreDefaults, labeling: { order: [], visible: {} } },
      },
      viewsStore: {
        columnsRaw: dimColumnsRaw,
        views: [
          {
            id: 1,
            title: "Custom",
            saved: true,
            key: "custom",
            // Opposite of soft defaults: show agreement + dim 9, hide dim 7.
            hiddenColumns: { explore: ["tasks:dimension_agreement_7"], labeling: [] },
            columnOrder: { "tasks:agreement": 1, "tasks:id": 2 },
          },
        ],
        selected: 1,
      },
    });
    root.viewsStore.fetchColumns();
    const view = root.viewsStore.selected;

    expect(view.hiddenColumns.explore).toContain("tasks:dimension_agreement_7");
    expect(view.hiddenColumns.explore).not.toContain("tasks:dimension_agreement_9");

    view.resetColumnsToProjectDefaults();

    expect(view.hiddenColumns.explore).toContain("tasks:dimension_agreement_9");
    expect(view.hiddenColumns.explore).toContain("tasks:agreement");
    expect(view.hiddenColumns.explore).not.toContain("tasks:dimension_agreement_7");
    expect(view.hiddenColumns.explore).not.toContain("tasks:id");
    expect(view.columnOrderSnapshot["tasks:dimension_agreement_7"]).toBe(2);
  });

  // FIT-3058: Quick View is the `labeling` mode of the same tab and reads the same role-filtered
  // catalog as the main grid. A column the role's deny list rejects is dropped from that catalog
  // server-side (FIT-2850), so soft defaults, stale aliases and Reset must never bring it back.
  describe("Quick View respects Data Manager column access (FIT-3058)", () => {
    const QuickViewRoot = ProjectRoot.views(() => ({
      get isLabeling() {
        return true;
      },
    }));

    const quickViewColumn = (id, extra = {}) => ({
      id,
      title: id,
      target: "tasks",
      type: "Number",
      visibility_defaults: { explore: true, labeling: true },
      ...extra,
    });

    // Catalog an Annotator receives when `agreement` is denied: the column is absent, not flagged.
    const allowedCatalog = [quickViewColumn("id")];
    const fullCatalog = [...allowedCatalog, quickViewColumn("agreement")];

    // Soft defaults (FIT-2845/2849 era data) still name the denied alias — stale or hand-written.
    const defaultsNamingDenied = {
      order: ["agreement", "id"],
      visible: { OW: ["id", "agreement"], AD: ["id", "agreement"], MA: ["id", "agreement"], AN: ["id", "agreement"] },
    };

    const createRoot = (columnsRaw, role) =>
      QuickViewRoot.create({
        project: {
          id: 42,
          dm_column_defaults: { explore: defaultsNamingDenied, labeling: defaultsNamingDenied },
        },
        SDK: { hasInterface: () => false, invoke: () => {}, role },
        viewsStore: {
          columnsRaw,
          views: [
            {
              id: 1,
              title: "Custom",
              saved: true,
              key: "custom",
              hiddenColumns: { explore: [], labeling: [] },
            },
          ],
          selected: 1,
        },
      });

    const quickViewColumnIds = (view) => view.fieldsAsColumns.filter((field) => !field.hidden).map((f) => f.id);

    it("keeps a denied column out of the Quick View table and picker after Reset", () => {
      History.navigate = mock(() => {});
      root = createRoot(allowedCatalog, "ANNOTATOR");
      root.viewsStore.fetchColumns();
      const view = root.viewsStore.selected;

      expect(root.isLabeling).toBe(true);

      view.resetColumnsToProjectDefaults();

      expect(quickViewColumnIds(view)).toEqual(["tasks:id"]);
      expect(view.targetColumns.map((c) => c.id)).not.toContain("tasks:agreement");
      expect(view.fieldsAsColumns.map((f) => f.id)).not.toContain("tasks:agreement");
    });

    it("does not reveal a denied column when Quick View hides every allowed column", () => {
      History.navigate = mock(() => {});
      root = createRoot(allowedCatalog, "ANNOTATOR");
      root.viewsStore.fetchColumns();
      const view = root.viewsStore.selected;

      view.hiddenColumns.add({ id: "tasks:id" });

      expect(view.hiddenColumns.labeling).toEqual(["tasks:id"]);
      expect(quickViewColumnIds(view)).toEqual([]);
    });

    it("does not give a new tab a denied column from soft defaults", () => {
      root = createRoot(allowedCatalog, "ANNOTATOR");
      root.viewsStore.fetchColumns();

      const { snapshot } = root.viewsStore.createSnapshot({});

      expect(snapshot.hiddenColumns.labeling).not.toContain("tasks:agreement");
      expect(Object.keys(snapshot.columnOrder ?? {})).not.toContain("tasks:agreement");
    });

    it("control: the same defaults still show the column when the catalog grants it", () => {
      History.navigate = mock(() => {});
      root = createRoot(fullCatalog, "OWNER");
      root.viewsStore.fetchColumns();
      const view = root.viewsStore.selected;

      view.resetColumnsToProjectDefaults();

      expect(quickViewColumnIds(view)).toContain("tasks:agreement");
    });
  });
});

describe("TabStore saveView conflict (PLT-1699)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  const conflict = {
    error: true,
    status: 409,
    response: {
      status_code: 409,
      detail: "This tab is being saved by another request. Please try again.",
    },
  };

  const createSavedView = (updateTabResult) => {
    const toasts = [];
    const calls = [];

    root = RootStore.create({
      SDK: {
        hasInterface: () => false,
        invoke: (event, payload) => event === "toast" && toasts.push(payload),
      },
    });
    unprotect(root);
    root.apiCall = mock(async (method, _params, _body, options) => {
      calls.push({ method, options });
      if (method === "updateTab") return updateTabResult();
      return { id: 1, title: "Saved", data: { filters: { conjunction: "and", items: [] } } };
    });
    root.viewsStore.views.push({ id: 1, title: "Saved", saved: true, key: "saved", conjunction: "and" });
    root.viewsStore.selected = 1;

    return { view: root.viewsStore.views[0], toasts, calls };
  };

  it("keeps local filters and does not refetch the tab when a concurrent save holds the lock", async () => {
    const { view, toasts, calls } = createSavedView(() => conflict);

    view.conjunction = "or";
    await root.viewsStore.saveView(view, { interaction: "filter" });

    expect(view.conjunction).toBe("or");
    expect(calls.map((call) => call.method)).toEqual(["updateTab"]);
    expect(calls[0].options.errorHandler(conflict)).toBe(true);
    expect(toasts).toEqual([{ message: conflict.response.detail, type: "error" }]);
  });

  it("sends the unchanged local filters again on the next save after a conflict", async () => {
    let attempt = 0;
    const bodies = [];
    const { view, calls } = createSavedView(() => {
      attempt += 1;
      return attempt === 1 ? conflict : { id: 1, title: "Saved", is_locked: false };
    });
    const apiCall = root.apiCall;
    root.apiCall = mock(async (method, params, body, options) => {
      if (method === "updateTab") bodies.push(body.body);
      return apiCall(method, params, body, options);
    });

    view.conjunction = "or";
    await view.save({ reload: false, interaction: "filter" });
    await view.save({ reload: false, interaction: "filter" });

    expect(calls.filter((call) => call.method === "updateTab")).toHaveLength(2);
    expect(bodies[1].data.filters.conjunction).toBe("or");
    expect(view.conjunction).toBe("or");

    // Once stored, an unchanged tab is deduped again.
    await view.save({ reload: false, interaction: "filter" });

    expect(calls.filter((call) => call.method === "updateTab")).toHaveLength(2);
  });
});
