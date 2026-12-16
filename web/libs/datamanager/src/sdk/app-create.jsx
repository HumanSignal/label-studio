import ReactDOM from "react-dom";
import { DataManagerShellSkeleton } from "@humansignal/app-common";
import { FF_DM_FAST_LOAD, isActive } from "@humansignal/core/lib/utils/feature-flags";
import { App } from "../components/App/App";
import { AppStore } from "../stores/AppStore";
import * as DataStores from "../stores/DataStores";
import { DynamicModel, registerModel } from "../stores/DynamicModel";
import { types } from "mobx-state-tree";
import { resolvePreloaded } from "./resolve-preloaded";

const createDynamicModels = (columns) => {
  const grouppedColumns = columns.reduce((res, column) => {
    res.set(column.target, res.get(column.target) ?? []);
    res.get(column.target).push(column);
    return res;
  }, new Map());

  grouppedColumns.forEach((columns, target) => {
    const dataStore = DataStores[target].create?.(columns);

    if (dataStore) registerModel(`${target}Store`, dataStore);
  });

  if (columns.length === 0) {
    registerModel("tasksStore", DataStores.tasks?.create());
  }

  /** temporary solution until we'll have annotations */
  registerModel("annotationsStore", DataStores.annotations?.create());
};

/**
 * Create DM React app
 * @param {HTMLElement} rootNode
 * @param {import("./dm-sdk").DataManager} datamanager
 * @returns {Promise<AppStore>}
 */
export const createApp = async (rootNode, datamanager) => {
  const isLabelStream = datamanager.mode === "labelstream";

  // Paint the progressive shell immediately inside rootNode while /api/dm/columns is still
  // settling so neither LSO nor LSE flashes an empty white container between mount and render.
  if (isActive(FF_DM_FAST_LOAD) && !isLabelStream && rootNode && typeof rootNode.nodeType === "number") {
    ReactDOM.render(<DataManagerShellSkeleton />, rootNode);
  }

  const preloadedColumns = datamanager.explorerPreload?.columns ?? null;
  if (datamanager.explorerPreload) datamanager.explorerPreload.columns = null;
  const response = await resolvePreloaded(preloadedColumns, () => datamanager.api.columns());

  if (!response || response.error) {
    const message = `
      ${response?.error ?? ""}
      LS API not available; check \`API_GATEWAY\` and \`LS_ACCESS_TOKEN\` env vars;
      also check \`data-project-id\` in \`public/index.html\`
    `;

    throw new Error(message);
  }

  const columns = response.columns ?? (Array.isArray(response) ? response : []);

  createDynamicModels(columns);

  // types.late is resolved once in MST, although,
  // we need it to be resolved each time DM is initialized
  // so both taskStore and annotationStore moved here to dynamically
  // initialized
  //
  // without it the columns set will be cached during navigation resulting
  // in incorrect dynamic columns and mapping mismatch
  const FinalStore = types.compose(
    AppStore,
    types.model("DataStore", {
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

  const appStore = FinalStore.create({
    viewsStore: {
      views: [],
      columnsRaw: columns,
    },
    project: datamanager.project ?? {},
    mode: datamanager.mode,
    showPreviews: datamanager.showPreviews,
    interfaces: Object.fromEntries(datamanager.interfaces),
    toolbar: datamanager.toolbar,
    availableActions: Array.from(datamanager.actions.values()).map(({ action }) => action),
  });

  appStore._sdk = datamanager;

  appStore.fetchData({ isLabelStream });

  window.DM = appStore;

  ReactDOM.render(<App app={appStore} />, rootNode);

  return appStore;
};
