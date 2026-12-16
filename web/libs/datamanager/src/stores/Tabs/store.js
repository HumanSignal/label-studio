import { applySnapshot, clone, destroy, flow, getRoot, getSnapshot, isAlive, types } from "mobx-state-tree";
import { History } from "../../utils/history";
import { guidGenerator } from "../../utils/random";
import { isDefined, unique } from "../../utils/utils";
import { CustomJSON } from "../types";
import { Tab } from "./tab";
import { TabColumn } from "./tab_column";
import { TabFilterType } from "./tab_filter_type";
import { TabHiddenColumns } from "./tab_hidden_columns";
import { serializeJsonForUrl, deserializeJsonFromUrl } from "@humansignal/core";
import { FF_DM_FAST_LOAD, FF_PROJECT_DM_COLUMN_DEFAULTS, isActive } from "@humansignal/core/lib/utils/feature-flags";
import { isEmpty } from "../../utils/helpers";
import { projectDefaultsForNewTab } from "./project_column_defaults";
import { resolvePreloaded } from "../../sdk/resolve-preloaded";
import {
  clearUnavailableVirtualFilters,
  noticeKeyForView,
  notifyVirtualFiltersRemoved,
  stripUnavailableFiltersFromVirtualSnapshot,
} from "./unavailable_filters";

const storeValue = (name, value) => {
  window.localStorage.setItem(name, value);
  return value;
};

const restoreValue = (name) => {
  const value = window.localStorage.getItem(name);

  return value ? value === "true" : false;
};

export const dataCleanup = (tab, columns) => {
  const { data } = tab;

  if (!data) return { ...tab };

  if (data.filters) {
    data.filters.items = data.filters.items.filter(({ filter }) => {
      return !!columns.find((c) => c.id === filter.replace(/^filter:/, ""));
    });
  }

  ["columnsDisplayType", "columnWidths"].forEach((key) => {
    data[key] = Object.fromEntries(
      Object.entries(data[key] ?? {}).filter(([col]) => {
        const match = columns.find((c) => c.id === col);
        return !!match && !match.isFilterOnlyColumn;
      }),
    );
  });

  // Keep synthetic table columns (select / show-source) in drag order; validate catalog ids.
  data.columnOrder = Object.fromEntries(
    Object.entries(data.columnOrder ?? {}).filter(([col]) => {
      if (col === "select" || col === "show-source") return true;
      const match = columns.find((c) => c.id === col);
      return !!match && !match.isFilterOnlyColumn;
    }),
  );

  // Only compatibility filter columns are pruned from the hidden lists. IDs of columns this
  // session cannot see stay untouched: agreement columns are role-gated and dimension columns
  // follow the project's dimensions, so dropping them would erase a manager's saved column
  // configuration as soon as such a session saves the view (FIT-2406).
  if (data.hiddenColumns) {
    const hiddenColumns = Object.fromEntries(
      Object.entries(data.hiddenColumns).map(([key, list]) => [
        key,
        (list ?? []).filter((columnID) => {
          const match = columns.find((c) => c.id === columnID);

          return !match?.isFilterOnlyColumn;
        }),
      ]),
    );

    return { ...tab, data: { ...data, hiddenColumns } };
  }

  return { ...tab, data };
};

const nextTempTabId = (views) => {
  const usedIds = new Set(views.map((view) => view.id));
  let candidate = -Date.now();

  while (usedIds.has(candidate)) {
    candidate -= 1;
  }

  return candidate;
};

// Must match ViewSaveConflictError.default_detail in data_manager/serializers.py.
const VIEW_SAVE_CONFLICT_MESSAGE = "This tab is being saved by another request. Please try again.";

/** 409 when another save of the same tab holds the row lock: keep local edits so the next save stores them. */
const isViewSaveConflict = (result) => result?.response?.detail === VIEW_SAVE_CONFLICT_MESSAGE;

const lockedViewResponseMessage = (result) => {
  if (isViewSaveConflict(result)) return null;

  const status = result?.status ?? result?.$meta?.status ?? result?.response?.status ?? result?.response?.status_code;
  const code = result?.response?.code;
  const detail = result?.response?.detail;

  if (status === 409 || code === "view_locked") {
    return typeof detail === "string" ? detail : "This tab has been locked. Refresh to see the latest tab settings.";
  }
  return null;
};

/** Race-condition save toast when an unlocked client discovers the tab is now locked. */
export const raceConditionLockToastMessage = (result, canManageLock = true) => {
  const lockedByName = canManageLock ? result.locked_by?.name || result.locked_by?.email : null;

  return lockedByName
    ? `This tab was locked by ${lockedByName}. Your changes could not be saved.`
    : "This tab was locked. Your changes could not be saved.";
};

const serverViewSnapshot = (view, columns, response) => {
  const { data, ...tab } = dataCleanup(response, columns ?? []);

  return {
    ...getSnapshot(view),
    ...tab,
    ...(data ?? {}),
    // MST identifiers are immutable; never overwrite id when refreshing an existing view.
    id: view.id,
    saved: true,
    virtual: false,
    hasData: !!data,
  };
};

const createNameCopy = (name) => {
  let newName = name;
  const matcher = /Copy(\s\(([\d]+)\))?/;
  const copyNum = newName.match(matcher);

  if (copyNum) {
    newName = newName.replace(matcher, (...match) => {
      const num = match[2];

      if (num) return `Copy (${Number(num) + 1})`;

      return "Copy (2)";
    });
  } else {
    newName += " Copy";
  }

  return newName;
};

const ORDERING_NOTICE = "This tab is sorted by a column you can't see, so that sort isn't applied.";

function notifyUnavailableOrdering(view) {
  if (!view?.ordering?.length) return;
  const columns = view.columns ?? [];
  if (!columns.length) return;
  const hiddenSort = view.ordering.some(
    (field) => !columns.some((column) => column.id === String(field).replace(/^-/, "")),
  );
  if (!hiddenSort) return;
  const notices = view.root?.viewsStore?.orderingNoticesShown;
  const noticeKey = noticeKeyForView(view);
  if (notices?.has(noticeKey)) return;
  notices?.add(noticeKey);
  view.root?.SDK?.invoke("toast", { message: ORDERING_NOTICE, type: "info" });
}

export const TabStore = types
  .model("TabStore", {
    selected: types.maybeNull(types.late(() => types.reference(Tab))),
    views: types.optional(types.array(Tab), []),
    availableFilters: types.optional(types.array(TabFilterType), []),
    columnsTargetMap: types.map(types.array(TabColumn)),
    columnsRaw: types.optional(CustomJSON, []),
    sidebarVisible: restoreValue("sidebarVisible"),
    sidebarEnabled: restoreValue("sidebarEnabled"),
  })
  .volatile(() => ({
    defaultHidden: null,
    // Per TabStore instance, keyed by `${projectId}_${viewId}` so SPA nav across
    // projects/orgs does not permanently suppress the ordering / filter notices.
    orderingNoticesShown: new Set(),
    filterNoticesShown: new Set(),
  }))
  .views((self) => ({
    get all() {
      return self.views;
    },

    get canClose() {
      return self.all.length > 1;
    },

    get columns() {
      const cols = self.columnsTargetMap ?? new Map();
      return cols.get(self.selected?.target ?? "tasks") ?? [];
    },

    get dataStore() {
      return getRoot(self).dataStore;
    },

    get taskStore() {
      return getRoot(self).taskStore;
    },

    get annotationStore() {
      return getRoot(self).annotationStore;
    },

    get lastView() {
      return self.views[self.views.length - 1];
    },

    serialize() {
      return self.views.map((v) => v.serialize());
    },

    /**
     * Soft project defaults for a newly created tab (FIT-2846).
     * Never call for existing saved/URL/browser tabs — only when constructing a new snapshot.
     */
    projectDefaultsSnapshot(hasCustomization = false) {
      const root = getRoot(self);
      const catalogDefaultHidden = self.defaultHidden ? getSnapshot(self.defaultHidden) : { explore: [], labeling: [] };

      return projectDefaultsForNewTab({
        enabled: isActive(FF_PROJECT_DM_COLUMN_DEFAULTS),
        defaults: root.project?.dm_column_defaults ?? null,
        surface: "explore",
        role: root.SDK?.role ?? null,
        columns: self.columns ?? [],
        catalogDefaultHidden,
        hasCustomization,
      });
    },
  }))
  .actions((self) => ({
    setSelected: flow(function* (view, options = {}) {
      let selected;

      if (typeof view === "string") {
        selected = yield self.getViewByKey(view);
      } else if (typeof view === "number") {
        selected = self.views.find((v) => v.id === view);
      } else if (view && view.id) {
        selected = self.views.find((v) => v.id === view.id);
      }
      if (!selected) {
        selected = self.views[0];
      }

      if (self.views.length === 0 && options.createDefault !== false) {
        view = null;
        yield self.createDefaultView();
      }

      if (selected && self.selected !== selected) {
        if (options.pushState !== false || !view) {
          History.navigate({ tab: selected.tabKey }, true);
        }

        self.dataStore.clear();
        self.selected = selected;

        const root = getRoot(self);

        // Paint tasks from the view-list payload immediately. Refresh the
        // selected view beside that request so a lock changed by someone else
        // is still picked up, without sitting in front of the task list.
        // Virtual-tab reload strips denied filters before the tasks request
        // (same policy as RefreshButton / initial apply).
        const queryBefore = selected.query;
        const reloadOptions = isActive(FF_DM_FAST_LOAD) ? { immediate: true } : undefined;
        let tasksPromise = selected.reload(reloadOptions);

        const finalizeSelection = () => {
          if (!isAlive(self)) return;
          notifyUnavailableOrdering(selected);
          root.SDK.invoke("tabChanged", selected);
          selected.selected._invokeChangeEvent();
        };

        if (selected.saved && selected.id && !options.skipTabRefresh) {
          const latest = yield root.apiCall("tab", { tabId: selected.id });
          // Navigating away destroys the store while this request is in flight.
          if (!isAlive(self)) return;
          if (self.selected === selected && !latest?.error && (latest.id == null || latest.id === selected.id)) {
            applySnapshot(selected, serverViewSnapshot(selected, self.columns, latest));
            // View-list payload can be stale on later tab switches. If the
            // single-view refresh changed filters/ordering, fetch tasks again.
            if (self.selected === selected && selected.query !== queryBefore) {
              tasksPromise = selected.reload(reloadOptions);
            }
          }
        }

        if (options.awaitTasks === false) {
          Promise.resolve(tasksPromise)
            .then(finalizeSelection)
            .catch(() => {});
          return;
        }

        yield tasksPromise;
        finalizeSelection();
      }
    }),

    deleteView: flow(function* (view, { autoselect = true } = {}) {
      if (autoselect && self.selected === view) {
        let newView;
        if (self.selected.opener) {
          newView = self.opener.referrer;
        } else {
          const index = self.views.indexOf(view);

          newView = index === 0 ? self.views[index + 1] : self.views[index - 1];
        }

        yield self.setSelected(newView.key);
      }

      if (view.saved) {
        yield getRoot(self).apiCall("deleteTab", { tabID: view.id });
      }

      destroy(view);
    }),

    createSnapshot(viewSnapshot = {}) {
      const isVirtual = !!viewSnapshot?.virtual;
      const tabStorageKey = isVirtual && viewSnapshot.projectId ? `virtual-tab-${viewSnapshot.projectId}` : null;
      const existingTabStorage = isVirtual && localStorage.getItem(tabStorageKey);
      const existingTabStorageParsed = existingTabStorage ? JSON.parse(existingTabStorage) : null;
      const urlTabIsVirtualCandidate = !!(viewSnapshot?.tab && isNaN(viewSnapshot.tab));
      const existingTabUrlParsed =
        isVirtual && urlTabIsVirtualCandidate ? self.snapshotFromUrl(viewSnapshot.tab) : null;
      const urlTabNotEmpty = !isEmpty(existingTabUrlParsed);
      const existingTab = urlTabNotEmpty ? existingTabUrlParsed : existingTabStorageParsed;
      const existingTabKey = urlTabNotEmpty ? viewSnapshot.tab : existingTabStorageParsed?.tab;
      let snapshot = {
        ...viewSnapshot,
        key: existingTabKey,
        tab: existingTabKey,
        ...(existingTab ?? viewSnapshot ?? {}),
        virtual: isVirtual || !!viewSnapshot?.virtual,
      };
      const stripped = stripUnavailableFiltersFromVirtualSnapshot(snapshot, self.availableFilters);
      snapshot = stripped.snapshot;
      const newTitle = snapshot.title ?? `New Tab ${self.views.length + 1}`;
      const newID = nextTempTabId(self.views);

      const hasCustomization = !!(
        existingTab ||
        snapshot.hiddenColumns ||
        (snapshot.columnOrder && Object.keys(snapshot.columnOrder).length > 0)
      );

      const projectDefaults = self.projectDefaultsSnapshot(hasCustomization);

      const defaultHiddenColumns = self.defaultHidden
        ? clone(self.defaultHidden)
        : {
            explore: [],
            labeling: [],
          };

      return {
        snapshot: {
          ...snapshot,
          id: newID,
          title: newTitle,
          key: snapshot.key ?? guidGenerator(),
          hiddenColumns: snapshot.hiddenColumns ?? projectDefaults.hiddenColumns ?? defaultHiddenColumns,
          ...(projectDefaults.columnOrder && !snapshot.columnOrder ? { columnOrder: projectDefaults.columnOrder } : {}),
        },
        deniedFiltersRemoved: stripped.removed,
      };
    },

    addView: flow(function* (viewSnapshot = {}, options) {
      const { autoselect = true, autosave = true, reload = true } = options ?? {};

      const { snapshot: newSnapshot, deniedFiltersRemoved } = self.createSnapshot(viewSnapshot);

      self.views.push(newSnapshot);
      const newView = self.views[self.views.length - 1];

      if (deniedFiltersRemoved) {
        notifyVirtualFiltersRemoved(newView);
      }

      if (autosave) {
        // with autosave it will be reloaded anyway
        yield newView.save({ reload: !autosave && reload });
      } else if (deniedFiltersRemoved && newView.virtual) {
        // Annotator virtual tabs load with autosave off, so nothing else rewrites
        // localStorage or the URL tab key. Persist the stripped snapshot now.
        newView.persistVirtual();
      }

      if (autoselect) {
        const selectedView = self.views[self.views.length - 1];

        self.setSelected(selectedView);
      }

      return newView;
    }),

    getViewByKey: flow(function* (key) {
      const view = self.views.find((v) => v.key === key);

      if (view) return view;
      const viewSnapshot = self.snapshotFromUrl(key);

      if (!viewSnapshot) return null;

      return yield self.addVirtualView(viewSnapshot);
    }),

    addVirtualView: flow(function* (viewSnapshot) {
      return yield self.addView(viewSnapshot, {
        autosave: false,
        // No need to select 'cause it's a selecting phase
        autoselect: false,
      });
    }),

    createDefaultView: flow(function* () {
      const projectDefaults = self.projectDefaultsSnapshot(false);
      const hiddenColumns = projectDefaults.hiddenColumns ?? self.defaultHidden;

      self.views.push({
        id: 0,
        title: "Default",
        hiddenColumns,
        ...(projectDefaults.columnOrder ? { columnOrder: projectDefaults.columnOrder } : {}),
      });

      let defaultView = self.views[self.views.length - 1];

      yield defaultView.save(defaultView);

      // at this point newly created tab does not exist
      // so we need to take in from the list once again
      defaultView = self.views[self.views.length - 1];
      self.selected = defaultView;
      getRoot(self).SDK.hasInterface("tabs") && defaultView.reload();
    }),

    snapshotFromUrl(viewQueryParam) {
      try {
        const viewSnapshot = deserializeJsonFromUrl(viewQueryParam);

        viewSnapshot.key = viewQueryParam;
        viewSnapshot.virtual = true;
        return viewSnapshot;
      } catch {
        return null;
      }
    },

    snapshotToUrl(snapshot) {
      return serializeJsonForUrl(snapshot);
    },

    saveView: flow(function* (view, { reload, interaction } = {}) {
      const needsLock = ["ordering", "filter"].includes(interaction);

      if (needsLock) view.lock();
      const { id: tabID } = view;
      const body = { body: view.snapshot };
      const params = { tabID };

      if (interaction !== undefined) Object.assign(params, { interaction });

      const root = getRoot(self);
      const apiMethod = !view.saved && root.apiVersion === 2 ? "createTab" : "updateTab";

      const result = yield root.apiCall(apiMethod, params, body, {
        errorHandler: isViewSaveConflict,
      });

      if (result.isCanceled) {
        return view;
      }

      const lockedMessage = lockedViewResponseMessage(result);

      if (lockedMessage) {
        root.SDK.invoke("toast", { message: lockedMessage, type: "error" });
        view.unlock();
        if (view.saved) {
          const latest = yield root.apiCall("tab", { tabId: view.id });
          if (!latest?.error) {
            applySnapshot(view, serverViewSnapshot(view, self.columns, latest));
          }
        }
        return view;
      }

      if (result.error) {
        view.unlock();
        // Nothing was stored, so the next tab.save() must not be deduped against this snapshot.
        view.snapshot = null;
        const detail = result?.response?.detail;
        root.SDK.invoke("toast", {
          message:
            typeof detail === "string"
              ? detail
              : "This tab could not be saved. Your filters or other changes were not stored.",
          type: "error",
        });
        return view;
      }

      // Locked tabs: backend may return 200 while silently ignoring non-allowlisted
      // config (filters/conjunction). Trust the server payload (including is_locked)
      // so a stale unlocked client does not keep local filters the backend dropped.
      // Unlocked tabs keep client filters (optimistic).
      if (result.is_locked === true && result.id === view.id) {
        if (!view.isLockedByManager) {
          const canManageLock = root.SDK?.tabControls?.lock !== false;
          const message = raceConditionLockToastMessage(result, canManageLock);

          root.SDK.invoke("toast", { message, type: "error" });
        }

        applySnapshot(view, serverViewSnapshot(view, self.columns, result));

        if (reload !== false) {
          view.reload({ interaction });
        }

        view.unlock();
        return view;
      }

      const viewSnapshot = getSnapshot(view);
      const newViewSnapshot = {
        ...viewSnapshot,
        ...result,
        saved: true,
        virtual: false,
        filters: viewSnapshot.filters,
        conjunction: viewSnapshot.conjunction,
      };

      if (result.id !== view.id) {
        const existingView = self.views.find((v) => v !== view && v.id === result.id);

        if (existingView) {
          applySnapshot(existingView, { ...newViewSnapshot, saved: true, virtual: false });
          root.SDK.hasInterface("tabs") && existingView.reload();
          self.setSelected(existingView);
          destroy(view);

          return existingView;
        }

        self.views.push({ ...newViewSnapshot, saved: true, virtual: false });
        const newView = self.views[self.views.length - 1];

        root.SDK.hasInterface("tabs") && newView.reload();
        self.setSelected(newView);
        destroy(view);

        return newView;
      }
      applySnapshot(view, newViewSnapshot);

      if (reload !== false) {
        view.reload({ interaction });
      }

      view.unlock();
      return view;
    }),
    updateViewLock: flow(function* (view, isLocked) {
      const root = getRoot(self);

      // Optimistically update so the lock icon reacts immediately.
      const previousLocked = view.is_locked;
      view.setLockState(isLocked);

      const result = yield root.apiCall("updateTab", { tabID: view.id }, { body: { is_locked: isLocked } });

      if (result.error) {
        view.setLockState(previousLocked);
        const detail = result?.response?.detail;
        root.SDK.invoke("toast", {
          message: typeof detail === "string" ? detail : "Unable to update the tab lock.",
          type: "error",
        });
        return view;
      }

      applySnapshot(view, serverViewSnapshot(view, self.columns, result));
      return view;
    }),

    updateViewOrder: flow(function* (source, destination) {
      // Detach the view from the original position
      const [removed] = self.views.splice(source, 1);
      const sn = getSnapshot(removed);

      // Insert the view at the new position
      self.views.splice(destination, 0, sn);

      const root = getRoot(self);
      const idList = {
        project: root.project.id,
        ids: self.views.map((obj) => {
          return obj.id;
        }),
      };

      const result = yield root.apiCall("orderTab", {}, { body: idList }, { alwaysExpectJSON: false });

      if (result?.error) {
        // Revert the local reorder so the UI matches the server state
        const [reinserted] = self.views.splice(destination, 1);
        self.views.splice(source, 0, getSnapshot(reinserted));
        root.SDK.invoke("toast", { message: "Unable to save tab order.", type: "error" });
      }
    }),
    duplicateView: flow(function* (view) {
      const sn = getSnapshot(view);

      self.views.push({
        ...sn,
        id: Number.MAX_SAFE_INTEGER,
        saved: false,
        key: guidGenerator(),
        title: createNameCopy(sn.title),
      });

      const newView = self.views[self.views.length - 1];

      yield newView.save();
      self.selected = self.views[self.views.length - 1];
      self.selected.reload();
    }),

    createView(viewSnapshot) {
      return Tab.create(viewSnapshot ?? {});
    },

    expandFilters() {
      self.sidebarEnabled = storeValue("sidebarEnabled", true);
      self.sidebarVisible = storeValue("sidebarVisible", true);
    },

    collapseFilters() {
      self.sidebarEnabled = storeValue("sidebarEnabled", false);
      self.sidebarVisible = storeValue("sidebarVisible", false);
    },

    toggleSidebar() {
      self.sidebarVisible = storeValue("sidebarVisible", !self.sidebarVisible);
    },

    fetchColumns({ deferSelectedReload = false } = {}) {
      const columns = self.columnsRaw;
      const targets = unique(columns.map((c) => c.target));
      const hiddenColumns = {};
      const addedColumns = new Set();

      // Clear availableFilters to rebuild it fresh
      self.availableFilters.clear();

      const createColumnPath = (columns, column) => {
        const result = [];

        if (column && column.parent) {
          const parentColums = columns.find((c) => {
            return !c.parent && c.id === column.parent && c.target === column.target;
          });

          result.push(createColumnPath(columns, parentColums).columnPath);
        }

        const parentPath = result.join(".");

        if (isDefined(column?.id)) {
          result.push(column.id);
        } else {
          console.warn("Column or id is not defined", column);
          console.warn("Columns", columns);
        }

        const columnPath = result.join(".");

        return { parentPath, columnPath };
      };

      targets.forEach((target) => {
        self.columnsTargetMap.set(target, []);
      });

      columns.forEach((col) => {
        if (!isDefined(col)) return;
        const { columnPath, parentPath } = createColumnPath(columns, col);

        const { target, visibility_defaults: visibility } = col;

        const columnID = `${target}:${columnPath}`;

        if (addedColumns.has(columnID)) return;

        const parent = parentPath ? `${target}:${parentPath}` : undefined;

        const children = col.children ? col.children.map((ch) => `${target}:${columnPath}.${ch}`) : undefined;

        const colsList = self.columnsTargetMap.get(col.target);

        colsList.push({
          ...col,
          id: columnID,
          alias: col.id,
          parent,
          children,
        });

        const column = colsList[colsList.length - 1];

        addedColumns.add(column.id);

        if (!col.children && column.filterable && (col?.visibility_defaults?.filter ?? true)) {
          self.availableFilters.push({
            id: `filter:${columnID}`,
            type: col.type,
            field: columnID,
            schema: col.schema ?? null,
          });
        }

        Object.entries(visibility ?? {}).forEach(([key, visible]) => {
          if (!visible) {
            hiddenColumns[key] = hiddenColumns[key] ?? [];
            hiddenColumns[key].push(column.id);
          }
        });
      });

      self.defaultHidden = TabHiddenColumns.create(hiddenColumns);

      for (const view of self.views) {
        if (view.virtual && clearUnavailableVirtualFilters(view)) {
          // RefreshButton refetches columns then reloads once; persist without a
          // nested tasks fetch so denied filters are gone before that reload.
          if (deferSelectedReload) {
            view.persistVirtual();
          } else {
            view.save({ reload: view === self.selected });
          }
        }
      }

      notifyUnavailableOrdering(self.selected);
    },

    fetchTabs: flow(function* (tab, taskID, labeling) {
      const tabId = Number.parseInt(tab);
      const root = getRoot(self);
      const preloadedViews = root.SDK?.explorerPreload?.views ?? null;
      if (root.SDK?.explorerPreload) root.SDK.explorerPreload.views = null;
      const response = yield resolvePreloaded(preloadedViews, () => root.apiCall("tabs"));
      const tabs = response.tabs ?? response ?? [];

      const snapshots = tabs.map((t) => {
        const { data, ...tab } = dataCleanup(t, self.columns ?? []);

        return {
          ...tab,
          ...(data ?? {}),
          saved: true,
          hasData: !!data,
        };
      });

      self.views.push(...snapshots);

      const fastLoadProgressive = isActive(FF_DM_FAST_LOAD) && !labeling && !isDefined(taskID);

      yield self.setSelected(Number.isNaN(tabId) ? tab : tabId, {
        pushState: tab === undefined,
        ...(fastLoadProgressive ? { skipTabRefresh: true, awaitTasks: false } : null),
      });

      if (fastLoadProgressive) {
        // Save any unsaved/normalized tab state in the background so the real DM shell +
        // column-aligned row skeletons paint immediately without waiting on an extra round trip.
        Promise.resolve(self.selected?.save?.()).catch(() => {});
      } else {
        yield self.selected?.save();
      }

      if (labeling) {
        getRoot(self).startLabelStream({
          pushState: false,
        });
      } else if (isDefined(taskID)) {
        const task = { id: Number.parseInt(taskID) };

        getRoot(self).startLabeling(task, {
          pushState: false,
        });
      }
    }),

    fetchSingleTab: flow(function* (tabKey, selectedItems) {
      let tab;
      const tabId = Number.parseInt(tabKey);

      if (!isNaN(tabKey) && !isNaN(tabId)) {
        const tabData = yield getRoot(self).apiCall("tab", { tabId });
        const { data, ...tabClean } = dataCleanup(tabData, self.columns ?? []);

        self.views.push({
          ...tabClean,
          ...(data ?? {}),
          selected: {
            all: selectedItems?.all,
            list: selectedItems.included ?? selectedItems.excluded ?? [],
          },
          saved: true,
          hasData: !!data,
        });
        tab = self.views[self.views.length - 1];
      } else {
        const viewSnapshot = {
          key: tabKey,
          virtual: true,
          title: tabKey,
          selected: {
            all: selectedItems?.all,
            list: selectedItems?.included ?? selectedItems?.excluded ?? [],
          },
        };
        tab = yield self.addVirtualView(viewSnapshot);
      }

      self.selected = tab;
    }),
  }));
