import { DataManagerShellSkeleton } from "@humansignal/app-common";
import { ff } from "@humansignal/core";
import { Button, buttonVariant, ModalWindow, ToastContext, ToastType, Spinner } from "@humansignal/ui";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { generatePath, useHistory } from "react-router";
import { Link, NavLink } from "react-router-dom";
import { Space } from "../../components/Space/Space";
import { useAPI } from "../../providers/ApiProvider";
import { useProject } from "../../providers/ProjectProvider";
import { useContextProps, useParams } from "../../providers/RoutesProvider";
import { addCrumb, deleteCrumb } from "../../services/breadrumbs";
import { cn } from "../../utils/bem";
import { isDefined } from "../../utils/helpers";
import { ImportModal } from "../CreateProject/Import/ImportModal";
import { ExportPage } from "../ExportPage/ExportPage";
import { clearProjectHotkeysRuntime } from "@humansignal/app-common/pages/AccountSettings/hooks/useHotkeys";
import { initializeDataManager } from "./initializeDataManager";
import { consumeLsoExplorerPreload, loadLsoExplorerBundle, preloadLsoExplorerData } from "./explorer-preload";
import { useReloadDataManagerOnProjectChange } from "./useReloadDataManagerOnProjectChange";
import { sanitizeHtml } from "../../../../../libs/editor/src/utils/sanitizeHtml";

import "./DataManager.prefix.css";

const loadDependencies = () => [import("@humansignal/datamanager"), import("@humansignal/editor")];
const loadEditorChunk = () => import("@humansignal/editor");

export { initializeDataManager };

const buildLink = (path, params) => {
  return generatePath(`/projects/:id${path}`, params);
};

export const DataManagerPage = ({ ...props }) => {
  const fastLoad = ff.isActive(ff.FF_DM_FAST_LOAD);
  const params = useParams();
  const routeProjectId = params?.id;
  const dependencies = useMemo(
    () => (fastLoad ? [loadLsoExplorerBundle(routeProjectId)] : loadDependencies()),
    [fastLoad, routeProjectId],
  );
  const toast = useContext(ToastContext);
  const root = useRef();
  const history = useHistory();
  const api = useAPI();
  const { project } = useProject();
  const setContextProps = useContextProps();
  const [crashed, _setCrashed] = useState(false);
  const [loading, setLoading] = useState(() => (fastLoad ? true : !window.DataManager || !window.LabelStudio));
  const dataManagerRef = useRef();
  /** Bumped in destroyDM so in-flight init after unmount cannot construct a detached DM. */
  const initGenerationRef = useRef(0);
  const projectId = project?.id;

  useEffect(() => {
    if (!fastLoad || !routeProjectId) return;
    preloadLsoExplorerData(routeProjectId);
  }, [fastLoad, routeProjectId]);

  const init = useCallback(async () => {
    if (!fastLoad && !window.LabelStudio) return;
    if (!window.DataManager) return;
    if (!root.current) return;
    if (!project?.id) return;
    if (dataManagerRef.current) return;

    const generation = initGenerationRef.current;

    const explorerPreload = fastLoad ? consumeLsoExplorerPreload(project.id) : undefined;
    let mlBackends;
    if (explorerPreload?.mlBackends) {
      try {
        mlBackends = await explorerPreload.mlBackends;
      } catch {
        mlBackends = await api.callApi("mlBackends", {
          params: { project: project.id },
        });
      }
    } else {
      mlBackends = await api.callApi("mlBackends", {
        params: { project: project.id },
      });
    }

    if (generation !== initGenerationRef.current || dataManagerRef.current || !root.current) {
      return;
    }

    const interactiveBacked = (mlBackends ?? []).find(({ is_interactive }) => is_interactive);

    const created = await initializeDataManager(
      root.current,
      props,
      {
        ...params,
        project,
        autoAnnotation: isDefined(interactiveBacked),
      },
      {
        isCancelled: () => generation !== initGenerationRef.current,
        fastLoad,
        explorerPreload,
        loadEditor: fastLoad ? loadEditorChunk : undefined,
      },
    );

    if (!created || generation !== initGenerationRef.current) {
      created?.destroy();
      return;
    }

    dataManagerRef.current = created;
    const dataManager = created;

    if (fastLoad) {
      setLoading(false);
    }

    Object.assign(window, { dataManager });

    dataManager.on("crash", (details) => {
      const error = details?.error;
      const isMissingTaskError = error?.startsWith("Task ID:");
      const isMissingProjectError = error?.startsWith("Project ID:");

      if (isMissingTaskError || isMissingProjectError) {
        const message = `The ${
          isMissingTaskError ? "task" : "project"
        } you are trying to access does not exist or is no longer available.`;

        toast.show({
          message,
          type: ToastType.error,
          duration: 10000,
        });
      }

      if (isMissingTaskError) {
        history.push(buildLink("", { id: params?.id ?? project?.id }));
      } else if (isMissingProjectError) {
        history.push("/projects");
      }
    });

    dataManager.on("settingsClicked", () => {
      history.push(buildLink("/settings/labeling", { id: params?.id ?? project?.id }));
    });

    dataManager.on("importClicked", () => {
      history.push(buildLink("/data/import", { id: params?.id ?? project?.id }));
    });

    // Navigate to Storage Settings and auto-open Add Source Storage modal
    dataManager.on("openSourceStorageModal", () => {
      history.push(buildLink("/settings/storage?open=source", { id: params?.id ?? project?.id }));
    });

    dataManager.on("exportClicked", () => {
      history.push(buildLink("/data/export", { id: params?.id ?? project?.id }));
    });

    dataManager.on("error", (response) => {
      api.handleError(response);
    });

    dataManager.on("toast", ({ message, type, id, duration }) => {
      toast.show({ message, type, id, duration });
    });

    dataManager.on("toast:dismiss", ({ id } = {}) => {
      toast.dismiss(id);
    });

    dataManager.on("navigate", (route) => {
      const target = route.replace(/^projects/, "");

      if (target) history.push(buildLink(target, { id: params?.id ?? project?.id }));
      else history.push("/projects");
    });

    if (interactiveBacked) {
      dataManager.on("lsf:regionFinishedDrawing", (_reg, group) => {
        const { lsf, task, currentAnnotation: annotation } = dataManager.lsf;
        const ids = group.map((r) => r.cleanId);
        const result = annotation.serializeAnnotation().filter((res) => ids.includes(res.id));

        const suggestionsRequest = api.callApi("mlInteractive", {
          params: { pk: interactiveBacked.id },
          body: {
            task: task.id,
            context: { result },
          },
        });

        // we'll check that we are processing the same task
        const wrappedRequest = new Promise(async (resolve, reject) => {
          const response = await suggestionsRequest;

          // right now task might be an old task,
          // so in order to get a current one we need to get it from lsf
          if (task.id === dataManager.lsf.task.id) {
            resolve(response);
          } else {
            reject();
          }
        });

        lsf.loadSuggestions(wrappedRequest, (response) => {
          if (response.data) {
            return response.data.result;
          }

          return null;
        });
      });
    }

    setContextProps({ dmRef: dataManager });
  }, [projectId, fastLoad]);

  const destroyDM = useCallback(() => {
    initGenerationRef.current += 1;
    if (dataManagerRef.current) {
      dataManagerRef.current.destroy();
      dataManagerRef.current = null;
    }
    // Allow re-init if the same root node is reused across projects.
    if (root.current?.dataset?.dmInitialized) {
      delete root.current.dataset.dmInitialized;
    }
    // Project overrides must not stick on Home / Projects / Help after leaving DM.
    clearProjectHotkeysRuntime();
  }, []);

  // Must run before the init effect so a same-mount :id change clears the old DM first.
  useReloadDataManagerOnProjectChange(projectId, destroyDM);

  useEffect(() => {
    Promise.all(dependencies)
      .then(() => {
        if (!fastLoad) setLoading(false);
      })
      .then(init);
  }, [init, dependencies, fastLoad]);

  useEffect(() => {
    // destroy the data manager when the component is unmounted
    return () => destroyDM();
  }, [destroyDM]);

  return crashed ? (
    <div className={cn("crash").toClassName()}>
      <div className={cn("crash").elem("info").toClassName()}>Project was deleted or not yet created</div>

      <Button to="/projects" aria-label="Back to projects">
        Back to projects
      </Button>
    </div>
  ) : (
    <>
      {loading && (
        <div className="flex-1 absolute inset-0">
          {fastLoad ? <DataManagerShellSkeleton /> : <Spinner size="large" fill />}
        </div>
      )}
      {/* Allow this to exist before the DataManager is initialized as the async app.fetchData call eventually calls startLabeling, and that requires the root element to exist */}
      <div ref={root} className={cn("datamanager").toClassName()} />
    </>
  );
};

DataManagerPage.path = "/data";
DataManagerPage.pages = {
  ExportPage,
  ImportModal,
};
DataManagerPage.context = ({ dmRef }) => {
  const { project } = useProject();
  const [mode, setMode] = useState(dmRef?.mode ?? "explorer");
  const [instructionsTitle, setInstructionsTitle] = useState(null);

  const links = {
    "/settings": "Settings",
  };

  const updateCrumbs = (currentMode) => {
    const isExplorer = currentMode === "explorer";

    if (isExplorer) {
      deleteCrumb("dm-crumb");
    } else {
      addCrumb({
        key: "dm-crumb",
        title: "Labeling",
      });
    }
  };

  const showLabelingInstruction = (currentMode) => {
    const isLabelStream = currentMode === "labelstream";
    const { expert_instruction, show_instruction } = project;

    if (isLabelStream && show_instruction && expert_instruction) {
      setInstructionsTitle("Labeling Instructions");
    }
  };

  const onDMModeChanged = (currentMode) => {
    setMode(currentMode);
    updateCrumbs(currentMode);
    showLabelingInstruction(currentMode);
  };

  useEffect(() => {
    if (dmRef) {
      dmRef.on("modeChanged", onDMModeChanged);
    }

    return () => {
      dmRef?.off?.("modeChanged", onDMModeChanged);
    };
  }, [dmRef, project]);

  return project && project.id ? (
    <Space size="small">
      {project.expert_instruction && mode !== "explorer" && (
        <Button size="small" look="outlined" onClick={() => setInstructionsTitle("Instructions")}>
          Instructions
        </Button>
      )}

      {Object.entries(links).map(([path, label]) => (
        <Link
          key={path}
          tag={NavLink}
          className={buttonVariant({ size: "small", look: "outlined" })}
          to={`/projects/${project.id}${path}`}
          data-external
        >
          {label}
        </Link>
      ))}
      <ModalWindow
        open={instructionsTitle !== null}
        onOpenChange={(open) => !open && setInstructionsTitle(null)}
        title={instructionsTitle ?? "Instructions"}
        size="medium"
        closeOnFocusOutside={false}
        dataTestId="labeling-instructions-modal"
      >
        <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(project.expert_instruction ?? "") }} />
      </ModalWindow>
    </Space>
  ) : null;
};
