import { act, render, screen } from "@testing-library/react";
import { types } from "mobx-state-tree";
import { FF_DM_FAST_LOAD } from "@humansignal/core/lib/utils/feature-flags";
import { SDKContext } from "../../../providers/SDKProvider";
import { Table } from "./Table";

const TaskItem = types
  .model("TestTableTaskItem", {
    id: types.identifierNumber,
    label: types.string,
    source: types.optional(types.string, "{}"),
    isHighlighted: false,
    isLoading: false,
  })
  .views(() => ({
    get isSelected() {
      return false;
    },
  }));

const SelectedModel = types
  .model("TestTableSelected", {
    all: false,
    list: types.optional(types.array(types.number), []),
  })
  .views((self) => ({
    get isAllSelected() {
      return self.all && self.list.length === 0;
    },
    get isIndeterminate() {
      return self.all ? self.list.length > 0 : self.list.length > 0;
    },
    isSelected(id) {
      return self.all ? !self.list.includes(id) : self.list.includes(id);
    },
  }))
  .actions((self) => ({
    toggle(id) {
      const idx = self.list.indexOf(id);
      if (idx >= 0) {
        self.list.splice(idx, 1);
      } else {
        self.list.push(id);
      }
    },
    toggleAll() {
      self.all = !self.all;
      self.list.clear();
    },
  }));

const ColumnModel = types.model("TestTableColumn", {
  id: types.identifier,
  alias: types.string,
  title: types.string,
  type: types.optional(types.string, "String"),
  currentType: types.optional(types.string, "String"),
  canOrder: false,
});

const ViewModel = types
  .model("TestTableView", {
    id: types.identifierNumber,
    ordering: types.optional(types.array(types.string), []),
    selected: types.optional(SelectedModel, {}),
    columns: types.optional(types.array(ColumnModel), []),
  })
  .views((self) => ({
    get root() {
      return { isLabeling: false, viewsStore: { selected: self }, project: {} };
    },
    get columnOrderSnapshot() {
      return {};
    },
  }))
  .actions((self) => ({
    setOrdering(next) {
      self.ordering.replace(next);
    },
  }));

const StoreModel = types
  .model("TestTableStore", {
    list: types.optional(types.array(TaskItem), []),
    view: ViewModel,
  })
  .views((self) => ({
    get viewsStore() {
      return { selected: self.view };
    },
    get project() {
      return {};
    },
  }))
  .actions((self) => ({
    // Mirrors DataStore.js (`self.list = [...newEntity]`), which mutates the MST ObservableArray in place.
    replaceList(items) {
      self.list = [...items];
    },
  }));

const mockSDK = {
  api: { task: mock(async () => ({})) },
  projectId: 1,
};

function createTestStore() {
  return StoreModel.create({
    list: [
      { id: 1, label: "Alpha" },
      { id: 2, label: "Beta" },
      { id: 3, label: "Gamma" },
    ],
    view: {
      id: 10,
      ordering: ["tasks:id"],
      columns: [
        { id: "tasks:id", alias: "id", title: "ID", type: "Number", currentType: "Number" },
        { id: "tasks:label", alias: "label", title: "Label", type: "String", currentType: "String" },
      ],
    },
  });
}

describe("Table MST reactivity under FF_DM_FAST_LOAD", () => {
  let rectSpy;

  beforeEach(() => {
    window.APP_SETTINGS = {
      feature_flags: {},
      feature_flags_default_value: false,
    };
    rectSpy = spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 900,
      height: 600,
      top: 0,
      left: 0,
      bottom: 600,
      right: 900,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    rectSpy?.mockRestore();
    window.APP_SETTINGS = undefined;
  });

  for (const flagEnabled of [false, true]) {
    describe(`when FF_DM_FAST_LOAD=${flagEnabled}`, () => {
      it("re-renders rows when MST dataStore.list is reordered in place with the same length", () => {
        window.APP_SETTINGS.feature_flags[FF_DM_FAST_LOAD] = flagEnabled;
        const store = createTestStore();
        const columns = store.view.columns.map((col) => ({
          id: col.id,
          alias: col.alias,
          title: col.title,
          type: col.type,
          original: col,
        }));
        const cellViews = {
          Number: ({ value }) => <span data-testid="cell-id">{value}</span>,
          String: ({ value }) => <span data-testid="cell-label">{value}</span>,
        };

        render(
          <SDKContext.Provider value={mockSDK}>
            <Table
              view={store.view}
              data={store.list}
              rowHeight={44}
              total={store.list.length}
              loadMore={async () => {}}
              columns={columns}
              hiddenColumns={[]}
              cellViews={cellViews}
              decoration={[]}
              order={store.view.ordering}
              isItemLoaded={() => true}
              sortingEnabled={false}
              selectedItems={store.view.selected}
              onSelectAll={() => store.view.selected.toggleAll()}
              onSelectRow={(id) => store.view.selected.toggle(id)}
              onRowClick={() => {}}
            />
          </SDKContext.Provider>,
        );

        const getRenderedLabels = () => screen.getAllByTestId("cell-label").map((el) => el.textContent);
        expect(getRenderedLabels()).toEqual(["Alpha", "Beta", "Gamma"]);

        const listRefBefore = store.list;
        act(() => {
          store.replaceList([
            { id: 3, label: "Gamma" },
            { id: 2, label: "Beta" },
            { id: 1, label: "Alpha" },
          ]);
        });
        // Confirm MST kept the exact same ObservableArray instance.
        expect(store.list).toBe(listRefBefore);

        expect(getRenderedLabels()).toEqual(["Gamma", "Beta", "Alpha"]);
      });

      it("updates header indeterminate checkbox and row checkbox on in-place MST selection edits", () => {
        window.APP_SETTINGS.feature_flags[FF_DM_FAST_LOAD] = flagEnabled;
        const store = createTestStore();
        const columns = store.view.columns.map((col) => ({
          id: col.id,
          alias: col.alias,
          title: col.title,
          type: col.type,
          original: col,
        }));
        const cellViews = {
          Number: ({ value }) => <span>{value}</span>,
          String: ({ value }) => <span>{value}</span>,
        };

        render(
          <SDKContext.Provider value={mockSDK}>
            <Table
              view={store.view}
              data={store.list}
              rowHeight={44}
              total={store.list.length}
              loadMore={async () => {}}
              columns={columns}
              hiddenColumns={[]}
              cellViews={cellViews}
              decoration={[]}
              order={store.view.ordering}
              isItemLoaded={() => true}
              sortingEnabled={false}
              selectedItems={store.view.selected}
              onSelectAll={() => store.view.selected.toggleAll()}
              onSelectRow={(id) => store.view.selected.toggle(id)}
              onRowClick={() => {}}
            />
          </SDKContext.Provider>,
        );

        const headerCheckbox = screen.getByLabelText("Select all rows");
        const row1Checkbox = screen.getByLabelText("Select Task 1");
        expect(headerCheckbox.checked).toBe(false);
        expect(headerCheckbox.indeterminate).toBe(false);
        expect(row1Checkbox.checked).toBe(false);

        act(() => {
          store.view.selected.toggle(1);
        });

        expect(screen.getByLabelText("Unselect Task 1").checked).toBe(true);
        expect(screen.getByLabelText("Select all rows").indeterminate).toBe(true);
      });
    });
  }
});
