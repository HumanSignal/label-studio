import { destroy, types } from "mobx-state-tree";
import { describe, it, expect, afterEach } from "bun:test";
import { DataStore, DataStoreItem } from "./index";

/**
 * FIT-2376: Tab switch clears the list/total before the next fetch. Without
 * loading=true at clear time, Table shows EmptyState (Import / No tasks)
 * instead of Spinner while the async tab reload is in flight.
 */
const Item = types.compose(
  "TestItem",
  DataStoreItem,
  types.model({
    id: types.identifierNumber,
  }),
);

const TestStore = DataStore("TestDataStore", {
  listItemType: Item,
  apiMethod: "tasks",
});

const Root = types.model({
  dataStore: types.optional(TestStore, {}),
});

describe("DataStore.clear (FIT-2376)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("sets loading true atomically when clearing so EmptyState does not flash before fetch", () => {
    root = Root.create({
      dataStore: {
        list: [{ id: 1 }, { id: 2 }],
        total: 2,
        loading: false,
      },
    });

    const { dataStore } = root;

    expect(dataStore.total).toBe(2);
    expect(dataStore.loading).toBe(false);

    dataStore.clear();

    // Mimics Table.jsx: Spinner when isLoading && total === 0; EmptyState when total === 0 alone
    expect(dataStore.total).toBe(0);
    expect(dataStore.list).toHaveLength(0);
    expect(dataStore.loading).toBe(true);
  });
});

describe("DataStore.setList mergeListItem hook (#9897)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  const SummaryItem = types.compose(
    "SummaryTestItem",
    DataStoreItem,
    types.model({
      id: types.identifierNumber,
      annotations_results: types.optional(types.string, ""),
      total_annotations: types.optional(types.number, 0),
      predictions_results: types.optional(types.string, ""),
      total_predictions: types.optional(types.number, 0),
    }),
  );

  const HookedStore = DataStore("HookedDataStore", {
    listItemType: SummaryItem,
    apiMethod: "tasks",
  }).actions((self) => ({
    mergeListItem(existing, incoming) {
      if (!existing) return incoming;
      const out = { ...incoming };

      if (out.annotations_results === "" && (out.total_annotations ?? 0) > 0 && existing.annotations_results) {
        out.annotations_results = existing.annotations_results;
      }
      return out;
    },
  }));

  const HookedRoot = types.model({
    dataStore: types.optional(HookedStore, {}),
  });

  it("lets the store preserve previously fetched values when a refetch returns unevaluated empties", () => {
    root = HookedRoot.create({});
    const { dataStore } = root;

    dataStore.setList({
      list: [{ id: 1, annotations_results: "choice=positive", total_annotations: 1 }],
      total: 1,
      reload: true,
    });
    dataStore.setList({
      list: [{ id: 1, annotations_results: "", total_annotations: 1 }],
      total: 1,
      reload: true,
    });

    expect(dataStore.list).toHaveLength(1);
    expect(dataStore.list[0].annotations_results).toBe("choice=positive");
  });

  it("leaves list behavior unchanged when no hook is defined", () => {
    root = Root.create({});
    root.dataStore.setList({ list: [{ id: 7 }], total: 1, reload: true });
    root.dataStore.setList({ list: [{ id: 7 }], total: 1, reload: true });
    expect(root.dataStore.list).toHaveLength(1);
  });
});

describe("DataStore.fetch debounce (FIT-2914)", () => {
  let root;
  let calls;

  const FetchRoot = types
    .model({
      dataStore: types.optional(TestStore, {}),
      viewsStore: types.optional(
        types.model({
          selected: types.maybeNull(types.frozen()),
        }),
        {},
      ),
      SDK: types.optional(types.frozen(), {
        type: "dm",
        invoke() {},
      }),
      API: types.optional(types.frozen(), {
        getSettingsByMethodName() {
          return undefined;
        },
      }),
    })
    .actions(() => ({
      apiCall() {
        calls.push(Date.now());
        return Promise.resolve({ total: 0, tasks: [] });
      },
    }));

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  it("starts the first task fetch immediately and debounces a later filter refresh", async () => {
    calls = [];
    root = FetchRoot.create({});

    const first = root.dataStore.fetch({ id: 7, reload: true });
    await Promise.resolve();
    expect(calls).toHaveLength(1);

    const secondStarted = Date.now();
    const second = root.dataStore.fetch({ id: 7, reload: true, interaction: "filter" });
    await Promise.resolve();
    expect(calls).toHaveLength(1);

    await new Promise((resolve) => setTimeout(resolve, 180));
    await second;
    await first;

    expect(calls).toHaveLength(2);
    expect(calls[1] - secondStarted).toBeGreaterThanOrEqual(140);
  });
});

/**
 * FIT-3936: a task opened by URL is added to the list with updateItem() when it is not on the loaded
 * page. A later page-1 reload replaced the whole list, so `selected` became undefined while
 * `selectedId` stayed set, and the editor could not present the task.
 */
describe("DataStore.setList keeps the selected item on reload (FIT-3936)", () => {
  let root;

  afterEach(() => {
    if (root) {
      destroy(root);
      root = null;
    }
  });

  const createStore = () => {
    root = Root.create({ dataStore: { list: [{ id: 1 }, { id: 2 }], total: 40 } });
    return root.dataStore;
  };

  it("keeps a task opened by URL selected when the page reload does not include it", () => {
    const dataStore = createStore();

    dataStore.updateItem(99, { id: 99 });
    dataStore.setSelected(99);
    expect(dataStore.selected?.id).toBe(99);

    dataStore.setList({ list: [{ id: 1 }, { id: 3 }], total: 40, reload: true });

    expect(dataStore.selected?.id).toBe(99);
    expect(dataStore.list.map((item) => item.id)).toEqual([1, 3, 99]);
  });

  it("replaces the selected item with the reloaded one when the page includes it", () => {
    const dataStore = createStore();

    dataStore.setSelected(2);
    dataStore.setList({ list: [{ id: 2 }, { id: 3 }], total: 40, reload: true });

    expect(dataStore.selected?.id).toBe(2);
    expect(dataStore.list.map((item) => item.id)).toEqual([2, 3]);
  });

  it("drops a selected item that came from a page when the reload no longer includes it", () => {
    const dataStore = createStore();

    // e.g. the open task was deleted by a Data Manager action, then the view reloaded
    dataStore.setSelected(2);
    dataStore.setList({ list: [{ id: 1 }, { id: 3 }], total: 39, reload: true });

    expect(dataStore.selected).toBeUndefined();
    expect(dataStore.list.map((item) => item.id)).toEqual([1, 3]);
  });

  it("drops a task opened by URL once a fetched page has included it", () => {
    const dataStore = createStore();

    dataStore.updateItem(99, { id: 99 });
    dataStore.setSelected(99);
    dataStore.setList({ list: [{ id: 99 }], total: 40, reload: false });
    dataStore.setList({ list: [{ id: 1 }], total: 39, reload: true });

    expect(dataStore.selected).toBeUndefined();
  });

  it("drops unselected items that are not on the reloaded page", () => {
    const dataStore = createStore();

    dataStore.setList({ list: [{ id: 3 }], total: 40, reload: true });

    expect(dataStore.selected).toBeUndefined();
    expect(dataStore.list.map((item) => item.id)).toEqual([3]);
  });
});
