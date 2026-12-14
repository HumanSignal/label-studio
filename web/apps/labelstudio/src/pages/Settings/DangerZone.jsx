import { useEffect, useMemo, useRef, useState } from "react";
import { useHistory } from "react-router";
import { Button, Card, Input, ModalWindow, Spinner, Typography, useToast } from "@humansignal/ui";
import { useUpdatePageTitle, createTitleFromSegments } from "@humansignal/core";
import { Space } from "../../components/Space/Space";
import { useAPI } from "../../providers/ApiProvider";
import { useProject } from "../../providers/ProjectProvider";
import { cn } from "../../utils/bem";

export const DangerZone = () => {
  const { project } = useProject();
  const api = useAPI();
  const history = useHistory();
  const toast = useToast();
  const [processing, setProcessing] = useState(null);

  useUpdatePageTitle(createTitleFromSegments([project?.title, "Danger Zone"]));

  const [danger, setDanger] = useState(null);

  const handleOnClick = (type) => () => {
    const actionConfig = {
      reset_cache: {
        title: "Reset Cache",
        message: (
          <>
            You are about to reset the cache for <strong>{project.title}</strong>. This action cannot be undone.
          </>
        ),
        requiredWord: "cache",
        buttonText: "Reset Cache",
      },
      tabs: {
        title: "Drop All Tabs",
        message: (
          <>
            You are about to drop all tabs for <strong>{project.title}</strong>. This action cannot be undone.
          </>
        ),
        requiredWord: "tabs",
        buttonText: "Drop All Tabs",
      },
      project: {
        title: "Delete Project",
        message: (
          <>
            You are about to delete the project <strong>{project.title}</strong>. This action cannot be undone.
          </>
        ),
        requiredWord: "delete",
        buttonText: "Delete Project",
      },
    };

    const config = actionConfig[type];

    if (!config) {
      return;
    }

    setDanger({
      ...config,
      onConfirm: async () => {
        setProcessing(type);
        try {
          if (type === "reset_cache") {
            await api.callApi("projectResetCache", {
              params: {
                pk: project.id,
              },
            });
            toast.show({ message: "Cache reset successfully" });
          } else if (type === "tabs") {
            await api.callApi("deleteTabs", {
              body: {
                project: project.id,
              },
            });
            toast.show({ message: "All tabs dropped successfully" });
          } else if (type === "project") {
            await api.callApi("deleteProject", {
              params: {
                pk: project.id,
              },
            });
            toast.show({ message: "Project deleted successfully" });
            history.replace("/projects");
          }
        } catch (error) {
          toast.show({ message: `Error: ${error.message}`, type: "error" });
        } finally {
          setProcessing(null);
        }
      },
    });
  };

  const buttons = useMemo(
    () => [
      {
        type: "annotations",
        disabled: true, //&& !project.total_annotations_number,
        label: `Delete ${project.total_annotations_number} Annotations`,
      },
      {
        type: "tasks",
        disabled: true, //&& !project.task_number,
        label: `Delete ${project.task_number} Tasks`,
      },
      {
        type: "predictions",
        disabled: true, //&& !project.total_predictions_number,
        label: `Delete ${project.total_predictions_number} Predictions`,
      },
      {
        type: "reset_cache",
        help:
          "Reset Cache may help in cases like if you are unable to modify the labeling configuration due " +
          "to validation errors concerning existing labels, but you are confident that the labels don't exist. You can " +
          "use this action to reset the cache and try again.",
        label: "Reset Cache",
      },
      {
        type: "tabs",
        help: "If the Data Manager is not loading, dropping all Data Manager tabs can help.",
        label: "Drop All Tabs",
      },
      {
        type: "project",
        help: "Deleting a project removes all tasks, annotations, and project data from the database.",
        label: "Delete Project",
      },
    ],
    [project],
  );

  return (
    <div className={cn("simple-settings").toClassName()}>
      <Typography variant="headline" size="medium" className="mb-tighter">
        Danger Zone
      </Typography>
      <Typography variant="body" size="medium" className="text-neutral-content-subtler mb-base">
        Perform these actions at your own risk. Actions you take on this page can't be reverted. Make sure your data is
        backed up.
      </Typography>

      {project.id ? (
        <div className="mt-base flex w-full max-w-[40rem] flex-col gap-wide">
          {buttons.map((btn) => {
            const waiting = processing === btn.type;
            const disabled = btn.disabled || (processing && !waiting);

            return (
              btn.disabled !== true && (
                <Card key={btn.type}>
                  <Card.Content className="flex flex-col items-start gap-tight">
                    <Typography variant="title" size="large">
                      {btn.label}
                    </Typography>
                    {btn.help && (
                      <Typography variant="body" size="small" className="text-neutral-content-subtler">
                        {btn.help}
                      </Typography>
                    )}
                    <Button
                      variant="negative"
                      look="outlined"
                      disabled={disabled}
                      waiting={waiting}
                      onClick={handleOnClick(btn.type)}
                      className="mt-tight"
                    >
                      {btn.label}
                    </Button>
                  </Card.Content>
                </Card>
              )
            );
          })}
        </div>
      ) : (
        <div className="mt-wider flex justify-center">
          <Spinner />
        </div>
      )}
      <DangerConfirmDialog config={danger} onClose={() => setDanger(null)} />
    </div>
  );
};

/** Asks for a typed confirmation word before a destructive project action. */
const DangerConfirmDialog = ({ config, onClose }) => {
  const [inputValue, setInputValue] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = useRef(config);
  if (config) shown.current = config;
  const { title, message, requiredWord = "", buttonText, onConfirm } = shown.current ?? {};
  const isValid =
    process.env.NODE_ENV === "development" || inputValue.trim().toLowerCase() === requiredWord.toLowerCase();

  useEffect(() => {
    if (config) setInputValue("");
  }, [config]);

  return (
    <ModalWindow
      open={config !== null}
      onOpenChange={() => {}}
      title={title}
      size="medium"
      showCloseButton={false}
      closeOnScrimClick={false}
      dataTestId="danger-zone-confirm-modal"
      footer={
        <Space align="end">
          <Button variant="neutral" look="outlined" onClick={onClose} data-testid="danger-zone-cancel-button">
            Cancel
          </Button>
          <Button
            variant="negative"
            disabled={!isValid || busy}
            waiting={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
              onClose();
            }}
            data-testid="danger-zone-confirm-button"
          >
            {buttonText}
          </Button>
        </Space>
      }
    >
      <Typography variant="body" size="medium" className="mb-tight">
        {message}
      </Typography>
      <Input
        label={`To proceed, type "${requiredWord}" in the field below:`}
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        autoFocus
        data-testid="danger-zone-confirmation-input"
        autoComplete="off"
      />
    </ModalWindow>
  );
};

DangerZone.title = "Danger Zone";
DangerZone.path = "/danger-zone";
