import { destroy, flow, types } from "mobx-state-tree";
import { runInAction } from "mobx";
import {
  emitDatamanagerEvent,
  emitDatamanagerTabEvent,
  labelingDisplayViewFromLsf,
} from "../utils/datamanagerTelemetry";
import { FF_DM_FAST_LOAD, FF_PROJECT_DM_COLUMN_DEFAULTS, isActive } from "@humansignal/core/lib/utils/feature-flags";
import { resolvePreloaded } from "../sdk/resolve-preloaded";
import { History } from "../utils/history";
import { isDefined } from "../utils/utils";
import { Action } from "./Action";
import * as DataStores from "./DataStores";
import { registerModel } from "./DynamicModel";
import { TabStore } from "./Tabs";
import { CustomJSON } from "./types";
import { User } from "./Users";
import { ActivityObserver } from "../utils/ActivityObserver";
import { normalizeColumnActionErrors } from "../utils/column-action-errors";
import { parseDmQueryParam } from "../utils/helpers";
import { labelStreamScopeParams } from "./labelStreamScope";

/**
 * @type {ActivityObserver | null}
 */
let networkActivity = null;

const PROJECTS_FETCH_PERIOD = 20 * 1000; // interaction timer for 20 sec fetch period for project api

/** The tab's ordering, selection and filters, as Data Manager actions receive them. */
const viewActionParams = (view) => ({
  ordering: view.ordering,
  selectedItems: view.selected?.snapshot ?? { all: false, included: [] },
  filters: {
    conjunction: view.conjunction ?? "and",
    items: view.serializedFilters ?? [],
  },
});

export const AppStore = types
  .model("AppStore", {
    mode: types.optional(types.enumeration(["explorer", "labelstream", "labeling"]), "explorer"),

    viewsStore: types.optional(TabStore, {
      views: [],
    }),

    project: types.optional(CustomJSON, {}),

    loading: types.optional(types.boolean, false),

    loadingData: false,

    users: types.optional(types.array(User), []),

    availableActions: types.optional(types.array(Action), []),

    serverError: types.map(CustomJSON),

    crashed: false,

    interfaces: types.map(types.boolean),

    toolbar: types.string,
  })
  .views((self) => ({
    /** @returns {import("../sdk/dm-sdk").DataManager} */
    get SDK() {
      return self._sdk;
    },

    /** @returns {import("../sdk/lsf-sdk").LSFWrapper} */
    get LSF() {
      return self.SDK.lsf;
    },

    /** @returns {import("../utils/api-proxy").APIProxy} */
    get API() {
      return self.SDK.api;
    },

    get apiVersion() {
      return self.SDK.apiVersion;
    },

    get isLabeling() {
      return !!self.dataStore?.selected || self.isLabelStreamMode || self.mode === "labeling";
    },

    get isLabelStreamMode() {
      return self.mode === "labelstream";
    },

    get isExplorerMode() {
      return self.mode === "explorer" || self.mode === "labeling";
    },

    get currentView() {
      return self.viewsStore.selected;
    },

    /**
     * Query params for the label stream history: the same filters, ordering and selection as next_task, so the
     * history keeps only tasks this stream covers (FIT-3976). Empty for a whole-project stream.
     */
    get labelStreamHistoryParams() {
      const view = self.currentView;
      if (!view) return {};
      const scope = labelStreamScopeParams(viewActionParams(view), localStorage.getItem("dm:labelstream:mode"));
      return Object.keys(scope).length ? { query: JSON.stringify(scope) } : {};
    },

    get dataStore() {
      switch (self.target) {
        case "tasks":
          return self.taskStore;
        case "annotations":
          return self.annotationStore;
        default:
          return null;
      }
    },

    get target() {
      return self.viewsStore.selected?.target ?? "tasks";
    },

    get labelingIsConfigured() {
      return self.project?.config_has_control_tags === true;
    },

    get labelingConfig() {
      return self.project.label_config_line ?? self.project.label_config;
    },

    get showPreviews() {
      return self.SDK.showPreviews;
    },

    get currentSelection() {
      return self.currentView.selected.snapshot;
    },

    get currentFilter() {
      return self.currentView.filterSnapshot;
    },

    get usersMap() {
      return new Map(self.users.map((user) => [user.id, user]));
    },
  }))
  .volatile(() => ({
    needsDataFetch: false,
    // Set when an action opts out of the automatic reload (result.reload === false), e.g. async Bulk
    // Review. Kept separate from needsDataFetch so the periodic project poll (which recomputes
    // needsDataFetch from counts) can't clear it; cleared only by an explicit/forced refresh.
    backgroundActionPending: false,
    projectFetch: false,
    requestsInFlight: new Map(),
    // The confirmation or notice the store is asking for: `{ kind: "confirm" | "notice", content }`, where
    // `content` is the dialog's props. The Data Manager root renders it (components/App/StoreDialogs).
    pendingDialog: null,
  }))
  .actions((self) => ({
    startPolling() {
      if (self._poll) return;
      if (self.SDK.polling === false) return;

      const poll = async (store) => {
        if (networkActivity.active) await store.fetchProject({ interaction: "timer" });
        store._poll = setTimeout(() => poll(store), PROJECTS_FETCH_PERIOD);
      };

      // The grid just loaded the project. Wait a full period before the timer
      // poll so it does not refetch in the same turn.
      self._poll = setTimeout(() => poll(self), PROJECTS_FETCH_PERIOD);
    },

    afterCreate() {
      networkActivity?.destroy();
      networkActivity = new ActivityObserver();
    },

    beforeDestroy() {
      clearTimeout(self._poll);
      window.removeEventListener("popstate", self.handlePopState);
      networkActivity.destroy();
    },

    setMode(mode) {
      self.mode = mode;
    },

    setActions(actions) {
      if (!Array.isArray(actions)) throw new Error("Actions must be an array");
      self.availableActions = actions;
    },

    removeAction(id) {
      const action = self.availableActions.find((action) => action.id === id);

      if (action) destroy(action);
    },

    interfaceEnabled(name) {
      return self.interfaces.get(name) === true;
    },

    enableInterface(name) {
      if (!self.interfaces.has(name)) {
        console.warn(`Unknown interface ${name}`);
      } else {
        self.interfaces.set(name, true);
      }
    },

    disableInterface(name) {
      if (!self.interfaces.has(name)) {
        console.warn(`Unknown interface ${name}`);
      } else {
        self.interfaces.set(name, false);
      }
    },

    setToolbar(toolbarString) {
      self.toolbar = toolbarString;
    },

    setTask: flow(function* ({ taskID, annotationID, pushState, interface: interfaceOption, quickviewTelemetryEvent }) {
      if (pushState !== false) {
        History.navigate({
          task: taskID,
          annotation: annotationID ?? null,
          interaction: null,
          region: null,
        });
      } else {
        const { task, region, annotation } = History.getParams();
        History.navigate(
          {
            task,
            region,
            annotation,
          },
          true,
        );
      }

      if (!isDefined(taskID)) return;

      self.setLoadingData(true);

      // Yield to browser so loading indicator paints before heavy store operations
      yield new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      if (self.mode === "labelstream") {
        yield self.taskStore.loadNextTask({
          select: !!taskID && !!annotationID,
        });
      }

      runInAction(() => {
        if (annotationID !== undefined) {
          self.annotationStore.setSelected(annotationID);
        } else {
          self.taskStore.setSelected(taskID);
        }
      });

      const taskPromise = self.taskStore.loadTask(taskID, {
        select: !!taskID && !!annotationID,
      });

      // wait for the task to be loaded and LSF to be initialized
      yield taskPromise.then(async () => {
        // wait for self.LSF to be initialized with currentAnnotation
        let maxWait = 1000;
        while (!self.LSF?.currentAnnotation && maxWait > 0) {
          await new Promise((resolve) => setTimeout(resolve, 1));
          maxWait -= 1;
        }

        if (self.LSF) {
          const { annotation: annIDFromUrl, region: regionIDFromUrl } = History.getParams();
          const task = self.taskStore.selected;

          let targetAnnotationID = annIDFromUrl;
          let isPrediction = false;

          if (annIDFromUrl && task) {
            const annotationObj = task.annotations?.find((a) => String(a.id) === String(annIDFromUrl));
            const predictionObj = task.predictions?.find((p) => String(p.id) === String(annIDFromUrl));

            if (predictionObj && !annotationObj) {
              isPrediction = true;
              targetAnnotationID = predictionObj.id;
            } else if (annotationObj) {
              targetAnnotationID = annotationObj.id;
            }
          }

          if (!targetAnnotationID) {
            const annotation = self.LSF?.currentAnnotation;
            targetAnnotationID = annotation?.pk ?? annotation?.id;
          }

          await self.LSF?.setLSFTask(self.taskStore.selected, targetAnnotationID, undefined, isPrediction);

          if (regionIDFromUrl) {
            setTimeout(() => {
              const currentAnn = self.LSF?.currentAnnotation;
              // Focus on the region by hiding all other regions
              currentAnn?.regionStore?.setRegionVisible(regionIDFromUrl);
              // Select the region so outliner details are visible
              currentAnn?.regionStore?.selectRegionByID(regionIDFromUrl);
            }, 0);
          }

          // Enable viewingAll mode if interface option is "annotations:view-all"
          const annotationStore = self.LSF?.lsf?.annotationStore;
          if (interfaceOption === "annotations:view-all" && annotationStore) {
            if (!annotationStore.viewingAll) {
              annotationStore.toggleViewingAllAnnotations();
            }
            // Don't set the tab - let it use whatever was last selected
          }

          if (quickviewTelemetryEvent) {
            emitDatamanagerEvent(quickviewTelemetryEvent, {
              project_id: self.project?.id,
              task_id: self.taskStore.selected?.id,
              ...labelingDisplayViewFromLsf(self.LSF),
            });
          }
        } else {
          console.error("LSF not initialized properly");
        }

        self.setLoadingData(false);
      });
    }),

    setLoadingData(value) {
      self.loadingData = value;
    },

    unsetTask(options) {
      try {
        self.annotationStore.unset();
        self.taskStore.unset();
      } catch (_e) {
        /* Something weird */
      }

      if (options?.pushState !== false) {
        History.navigate({ task: null, annotation: null });
      }
    },

    unsetSelection() {
      self.annotationStore.unset({ withHightlight: true });
      self.taskStore.unset({ withHightlight: true });
    },

    createDataStores() {
      const grouppedColumns = self.viewsStore.columns.reduce((res, column) => {
        res.set(column.target, res.get(column.target) ?? []);
        res.get(column.target).push(column);
        return res;
      }, new Map());

      grouppedColumns.forEach((columns, target) => {
        const dataStore = DataStores[target].create?.(columns);

        if (dataStore) registerModel(`${target}Store`, dataStore);
      });
    },

    startLabelStream(options = {}) {
      if (!self.confirmLabelingConfigured()) return;

      const nextAction = () => {
        self.SDK.setMode("labelstream");

        if (options?.pushState !== false) {
          History.navigate({ labeling: 1 });
          emitDatamanagerTabEvent(self.currentView, "dm_label_stream_started", {
            mode: localStorage.getItem("dm:labelstream:mode") ?? "all",
          });
        }
      };

      if (self.LSF?.lsf?.annotationStore?.selected?.commentStore?.hasUnsaved) {
        self.showConfirm({
          title: "You have unsaved changes",
          children:
            "There are comments which are not persisted. Please submit the annotation. Continuing will discard these comments.",
          onOk() {
            nextAction();
          },
          okText: "Discard and continue",
        });
        return;
      }

      nextAction();
    },

    startLabeling(item, options = {}) {
      if (!self.confirmLabelingConfigured()) return;

      if (self.dataStore.loadingItem) return;

      const nextAction = () => {
        self.SDK.setMode("labeling");

        if (item?.id && !item.isSelected) {
          const labelingParams = {
            pushState: options?.pushState,
            interface: options?.interface,
          };

          if (isDefined(item.task_id)) {
            Object.assign(labelingParams, {
              annotationID: item.id,
              taskID: item.task_id,
            });
          } else {
            Object.assign(labelingParams, {
              taskID: item.id,
            });
          }

          self.setTask({
            ...labelingParams,
            quickviewTelemetryEvent: isDefined(item?.task_id) ? "review_quickview_opened" : "label_quickview_opened",
          });
        } else {
          self.closeLabeling();
        }
      };

      if (self.LSF?.lsf?.annotationStore?.selected?.commentStore?.hasUnsaved) {
        self.showConfirm({
          title: "You have unsaved changes",
          children:
            "There are comments which are not persisted. Please submit the annotation. Continuing will discard these comments.",
          onOk() {
            nextAction();
          },
          okText: "Discard and continue",
        });
        return;
      }

      nextAction();
    },

    /** Ask the user to confirm. `content` is the props of a ConfirmDialog (title, children, okText, onOk...). */
    showConfirm(content) {
      self.pendingDialog = { kind: "confirm", content };
    },

    /** Tell the user something. `content` is the props of an InfoDialog (title, children...). */
    showNotice(content) {
      self.pendingDialog = { kind: "notice", content };
    },

    /** Clears `dialog` once it has closed. A dialog its confirm button queued in the meantime is kept. */
    dismissDialog(dialog) {
      if (self.pendingDialog === dialog) self.pendingDialog = null;
    },

    confirmLabelingConfigured() {
      if (!self.labelingIsConfigured) {
        self.showConfirm({
          title: "You're almost there!",
          children: "Before you can annotate the data, set up labeling configuration",
          onOk() {
            self.SDK.invoke("settingsClicked");
          },
          okText: "Go to setup",
        });
        return false;
      }
      return true;
    },

    closeLabeling: flow(function* closeLabeling(options) {
      const { SDK } = self;

      // Flush draft and tear down LSF before unsetTask/setMode unmount <Labeling />.
      yield SDK.destroyLSF();

      self.unsetTask(options);

      let viewId;
      const tabFromURL = History.getParams().tab;

      if (isDefined(self.currentView)) {
        viewId = self.currentView.tabKey;
      } else if (isDefined(tabFromURL)) {
        viewId = tabFromURL;
      } else if (isDefined(self.viewsStore)) {
        viewId = self.viewsStore.views[0]?.tabKey;
      }

      if (isDefined(viewId)) {
        History.forceNavigate({ tab: viewId });
      }

      SDK.setMode("explorer");
    }),

    handlePopState: (({ state }) => {
      const { tab, task, annotation, labeling, region } = state ?? {};

      if (tab) {
        const tabId = Number.parseInt(tab);

        self.viewsStore.setSelected(Number.isNaN(tabId) ? tab : tabId, {
          pushState: false,
          createDefault: false,
        });
      }

      if (task) {
        const params = {};

        if (annotation) {
          params.task_id = Number.parseInt(task);
          params.id = Number.parseInt(annotation);
        } else {
          params.id = Number.parseInt(task);
        }
        if (region) {
          params.region = region;
        } else {
          delete params.region;
        }

        self.startLabeling(params, { pushState: false });
      } else if (labeling) {
        self.startLabelStream({ pushState: false });
      } else {
        self.closeLabeling({ pushState: false });
      }
    }).bind(self),

    resolveURLParams() {
      window.addEventListener("popstate", self.handlePopState);
    },

    setLoading(value) {
      self.loading = value;
    },

    /**
     * Shallow-merge fields onto the in-memory project (e.g. after Save as Default).
     * Prefer this over a full fetchProject when the caller already has the updated payload —
     * Reset / new tabs read `project.dm_column_defaults` from this store (FIT-2847).
     */
    patchProject(fields) {
      if (!fields || typeof fields !== "object") return;
      self.project = Object.assign({}, self.project ?? {}, fields);
    },

    /**
     * Re-fetch /api/dm/columns and rebuild the filter catalog.
     * Used by the Refresh button so mid-session denials are reflected before
     * the tasks request (FIT-2850). Does not reload tasks itself.
     */
    refreshColumns: flow(function* () {
      const response = yield self.apiCall("columns");
      if (!response || response.error) return false;

      const columns = response.columns ?? (Array.isArray(response) ? response : []);
      self.viewsStore.columnsRaw = columns;
      self.viewsStore.fetchColumns({ deferSelectedReload: true });
      return true;
    }),

    fetchProject: flow(function* (options = {}) {
      self.projectFetch = options.force === true;

      // A forced fetch is an explicit refresh (e.g. the Refresh button), which fully reloads the view,
      // so any pending background-action highlight is now resolved.
      if (options.force === true) {
        self.backgroundActionPending = false;
      }

      const isTimer = options.interaction === "timer";
      const params =
        options && options.interaction
          ? {
              interaction: options.interaction,
              ...(isTimer
                ? {
                    include: [
                      "task_count",
                      "task_number",
                      "annotation_count",
                      "num_tasks_with_annotations",
                      "queue_total",
                    ].join(","),
                  }
                : null),
            }
          : null;

      try {
        const preloadedProject =
          !options.force && !options.interaction && isActive(FF_DM_FAST_LOAD)
            ? (self.SDK?.explorerPreload?.project ?? null)
            : null;
        if (preloadedProject && self.SDK?.explorerPreload) {
          self.SDK.explorerPreload.project = null;
        }
        const newProject = preloadedProject
          ? yield resolvePreloaded(preloadedProject, () => self.apiCall("project", params))
          : yield self.apiCall("project", params);
        const hasExistingProjectData = Object.entries(self.project ?? {}).length > 0;
        const hasNewProjectData = Object.entries(newProject ?? {}).length > 0;

        self.needsDataFetch =
          options.force !== true && hasExistingProjectData && hasNewProjectData
            ? self.project.task_count !== newProject.task_count ||
              self.project.task_number !== newProject.task_number ||
              self.project.annotation_count !== newProject.annotation_count ||
              self.project.num_tasks_with_annotations !== newProject.num_tasks_with_annotations
            : false;

        if (options.interaction === "timer") {
          self.project = Object.assign(self.project ?? {}, newProject ?? {});
        } else if (JSON.stringify(newProject ?? {}) !== JSON.stringify(self.project ?? {})) {
          self.project = newProject;
        }
      } catch {
        // When in timer (polling project counts) mode, we can still continue
        // but we need to crash for non-polling interactions
        // because we can't display the app without the project itself and will need to redirect
        if (options.interaction !== "timer") {
          self.crash({
            error: `Project ID: ${self.SDK.projectId} does not exist or is no longer available`,
            redirect: true,
          });
        }
        return false;
      }
      self.projectFetch = false;
      return true;
    }),

    /**
     * @deprecated Use the useActions hook instead for better caching and performance
     * This method is kept for backward compatibility but is no longer actively used
     */
    fetchActions: flow(function* () {
      try {
        const serverActions = yield self.apiCall("actions");

        const actions = (serverActions ?? []).map((action) => {
          return [action, undefined];
        });

        self.SDK.updateActions(actions);
      } catch (error) {
        console.error("Error fetching actions:", error);
      }
    }),

    fetchActionForm: flow(function* (actionId) {
      const form = yield self.apiCall("actionForm", { actionId });
      return form;
    }),

    fetchUsers: flow(function* () {
      const list = yield self.apiCall("users", {
        __useQueryCache: {
          prefixKey: "organizationMembers",
          staleTime: 60 * 1000,
        },
      });

      self.users.push(...list);
    }),

    fetchData: flow(function* ({ isLabelStream } = {}) {
      self.setLoading(true);

      const { tab, task, labeling, query } = History.getParams();

      self.viewsStore.fetchColumns();

      const fastLoadEnabled = isActive(FF_DM_FAST_LOAD);
      const skipInitialProjectFetch =
        fastLoadEnabled && Boolean(self.SDK?.projectPreloaded) && isDefined(self.project?.id);
      const applyProjectDefaultsFirst = isActive(FF_PROJECT_DM_COLUMN_DEFAULTS);

      // FIT-2846: when project soft defaults are enabled, finish fetchProject before constructing
      // the first Default / virtual tab so defaults are available. Flag-off keeps parallel fetch.
      let projectFetched = true;
      if (applyProjectDefaultsFirst && !skipInitialProjectFetch) {
        projectFetched = yield self.fetchProject();
      }

      const shouldLoadTabs = !isLabelStream || (self.project?.show_annotation_history && task);
      const shouldLoadLabelStreamTab = isLabelStream && !!tab;
      const tabRequests = [];

      if (projectFetched && shouldLoadTabs) {
        if (self.SDK.settings?.onlyVirtualTabs && self.project?.show_annotation_history && !task) {
          tabRequests.push(
            self.viewsStore.addView(
              {
                virtual: true,
                projectId: self.SDK.projectId,
                tab,
              },
              { autosave: false, reload: false },
            ),
          );
        } else if (self.SDK.type === "labelops") {
          tabRequests.push(
            self.viewsStore.addView(
              {
                virtual: false,
                projectId: self.SDK.projectId,
                tab,
              },
              { autosave: false, autoSelect: true, reload: true },
            ),
          );
        } else {
          tabRequests.push(self.viewsStore.fetchTabs(tab, task, labeling));
        }
      } else if (projectFetched && shouldLoadLabelStreamTab) {
        const { selectedItems } = parseDmQueryParam(query);

        tabRequests.push(self.viewsStore.fetchSingleTab(tab, selectedItems ?? {}));
      }

      if (applyProjectDefaultsFirst || skipInitialProjectFetch) {
        if (tabRequests.length) {
          yield Promise.all(tabRequests);
        }
      } else {
        const requests = [self.fetchProject(), ...tabRequests];
        [projectFetched] = yield Promise.all(requests);
      }

      if (projectFetched) {
        self.resolveURLParams();

        self.setLoading(false);

        self.startPolling();
      }
    }),

    /**
     * Main API calls provider for the whole application.
     * `params` are used both for var substitution and query params if var is unknown:
     * `{ project: 123, order: "desc" }` for method `"tasks": "/project/:pk/tasks"`
     * will produce `/project/123/tasks?order=desc` url
     * @param {string} methodName one of the methods in api-config
     * @param {object} params url vars and query string params
     * @param {object} body for POST/PATCH requests
     * @param {{ errorHandler?: fn, headers?: object, allowToCancel?: boolean }} [options] additional options like errorHandler
     */
    apiCall: flow(function* (methodName, params, body, options) {
      const isAllowCancel = options?.allowToCancel;
      const controller = new AbortController();
      const signal = controller.signal;
      const apiTransform = self.SDK.apiTransform?.[methodName];
      const requestParams = apiTransform?.params?.(params) ?? params ?? {};
      const requestBody = apiTransform?.body?.(body) ?? body ?? {};
      const requestHeaders = apiTransform?.headers?.(options?.headers) ?? options?.headers ?? {};
      const requestKey = `${methodName}_${JSON.stringify(params || {})}`;

      if (isAllowCancel) {
        requestHeaders.signal = signal;
        if (self.requestsInFlight.has(requestKey)) {
          /* if already in flight cancel the first in favor of new one */
          self.requestsInFlight.get(requestKey).abort();
          console.log(`Request ${requestKey} canceled`);
        }
        self.requestsInFlight.set(requestKey, controller);
      }
      const result = yield self.API[methodName](requestParams, {
        headers: requestHeaders,
        body: requestBody.body ?? requestBody,
        options,
      });

      if (isAllowCancel) {
        result.isCanceled = signal.aborted;
        self.requestsInFlight.delete(requestKey);
      }
      // We don't want to show errors when loading data in polling mode
      // we will just allow it to try again later
      const resultStatusCode =
        result?.status ?? result?.$meta?.status ?? result?.response?.status ?? result?.response?.status_code;
      if (result.error && resultStatusCode !== 404 && !signal.aborted && params?.interaction !== "timer") {
        if (options?.errorHandler?.(result)) {
          return result;
        }

        // Done is not an "Errors occurred" chip. The app ends the label stream on its finished screen.
        const displayReason =
          result?.response && typeof result.response === "object" ? result.response.display_context?.reason : undefined;
        if (resultStatusCode === 403 && displayReason === "PROJECT_DONE") {
          self.SDK.invoke("error", result);
          return result;
        }

        if (result.response) {
          try {
            self.serverError.set(methodName, {
              error: "Something went wrong",
              response: result.response,
            });
          } catch {
            // ignore
          }
        }

        console.warn({
          message: "Error occurred when loading data",
          description: result?.response?.detail ?? result.error,
        });

        self.SDK.invoke("error", result);

        // notification.error({
        //   message: "Error occurred when loading data",
        //   description: result?.response?.detail ?? result.error,
        // });
      } else {
        try {
          self.serverError.delete(methodName);
        } catch {
          // ignore
        }
      }

      return result;
    }),

    invokeAction: flow(function* (actionId, options = {}) {
      const view = self.currentView ?? {};
      const viewReloaded = view;
      let projectFetched = self.project;

      const needsLock = self.availableActions.findIndex((a) => a.id === actionId) >= 0;

      const actionCallback = self.SDK.getAction(actionId);

      if (view && needsLock && !actionCallback) view.lock();

      const labelStreamMode = localStorage.getItem("dm:labelstream:mode");

      // @todo this is dirty way to sync across nested apps
      const viewParams = viewActionParams(view);
      // next_task sends only the params of the stream's mode (don't apply filters for "all")
      const actionParams = actionId === "next_task" ? labelStreamScopeParams(viewParams, labelStreamMode) : viewParams;

      if (actionId === "add_data_field") {
        actionParams.visibleTaskIds = view.dataStore?.list?.map((task) => task.id) ?? [];
      }

      if (actionCallback instanceof Function) {
        const result = actionCallback(actionParams, view);
        emitDatamanagerTabEvent(view, "dm_action_invoked", {
          action_id: actionId,
          select_all: actionParams.selectedItems?.all === true,
          selected_count: view.selectedCount ?? null,
          client_side: true,
        });
        self.SDK.invoke("actionDialogOkComplete", actionId, {
          result,
          view: viewReloaded,
          project: projectFetched,
        });
        return result;
      }

      const requestParams = {
        id: actionId,
      };

      if (isDefined(view.id) && !view?.virtual) {
        requestParams.tabID = view.id;
      }

      if (options.body) {
        Object.assign(actionParams, options.body);
      }

      const result = yield self.apiCall(
        "invokeAction",
        requestParams,
        {
          body: actionParams,
        },
        {
          errorHandler: () => actionId === "add_data_field",
        },
      );

      // next_task runs once per task in the label stream; it is not a bulk action.
      if (actionId !== "next_task") {
        emitDatamanagerTabEvent(view, "dm_action_invoked", {
          action_id: actionId,
          select_all: actionParams.selectedItems?.all === true,
          selected_count: view.selectedCount ?? null,
          success: Boolean(result && !result.error),
          async: Boolean(result?.async),
        });
      }

      if (actionId === "add_data_field") {
        if (!result || result.error) {
          // Keep the dialog open and let it render the specific message(s) instead of a
          // transient toast, so the user can correct their input without re-entering it.
          view?.unlock?.();
          return {
            error: true,
            errorMessages: normalizeColumnActionErrors(result),
            validationErrors: result?.response?.validation_errors,
          };
        }

        if (result.manual_refresh_required) {
          const isAddOperation = result.column_operation === "add";

          self.SDK.invoke("toast", {
            message: isAddOperation
              ? "Column added. Refresh the page to see the new column."
              : "Column updated. Use the Refresh button to see the latest data.",
            type: "success",
          });
          if (!isAddOperation) {
            self.backgroundActionPending = true;
          }
          view?.clearSelection?.();
          view?.unlock?.();
          self.SDK.invoke("actionDialogOkComplete", actionId, {
            result,
            view: viewReloaded,
            project: projectFetched,
          });
          return result;
        }
      }

      if (result.async) {
        const message =
          result.reload === false
            ? "Your action is being processed in the background. Refresh to see the latest results."
            : "Your action is being processed in the background.";
        self.SDK.invoke("toast", { message, type: "info" });
      }

      if (result.reload) {
        yield self.SDK.reload();
        self.SDK.invoke("actionDialogOkComplete", actionId, {
          result,
          view: viewReloaded,
          project: projectFetched,
        });
        return;
      }

      // An async action can explicitly opt out of an automatic reload (e.g. async Bulk Review): reloading
      // now would only refresh the first page while the background job is still running. Highlight the
      // Refresh button instead so the user can reload once the job has finished. Synchronous actions
      // (e.g. delete_tasks) may also return reload: false for unrelated reasons, so require async: true
      // here to avoid skipping the normal refresh below for them.
      if (result.async && result.reload === false) {
        self.backgroundActionPending = true;
        view?.clearSelection?.();
        view?.unlock?.();
        self.SDK.invoke("actionDialogOkComplete", actionId, {
          result,
          view: viewReloaded,
          project: projectFetched,
        });
        return result;
      }

      if (options.reload !== false) {
        yield view.reload();
        // A synchronous action has fully applied by the time it returns, and we just reloaded the view,
        // so the displayed data is current — fetch the project forced to skip the count-drift check that
        // would otherwise flag the Refresh button as stale just because the action changed the counts.
        // Async actions keep the non-forced fetch so their still-running job can legitimately highlight it.
        yield self.fetchProject(result.async ? {} : { force: true });
        projectFetched = self.project;
        view.clearSelection();
      }

      view?.unlock?.();

      self.SDK.invoke("actionDialogOkComplete", actionId, {
        result,
        view: viewReloaded,
        project: projectFetched,
      });
      return result;
    }),

    crash(options = {}) {
      if (options.redirect !== true) {
        self.destroy();
        self.crashed = true;
      }
      self.SDK.invoke("crash", options);
    },

    destroy() {
      if (self.taskStore) {
        self.taskStore?.clear();
        self.taskStore = undefined;
      }

      if (self.annotationStore) {
        self.annotationStore?.clear();
        self.annotationStore = undefined;
      }

      clearTimeout(self._poll);
    },
  }));
