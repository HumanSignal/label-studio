import React from "react";
import { useHistory } from "react-router";
import { ToggleItems } from "../../components";
import { Button, ModalWindow } from "@humansignal/ui";
import { Space } from "../../components/Space/Space";
import { useAPI } from "../../providers/ApiProvider";
import { cn } from "../../utils/bem";
import { ConfigPage } from "./Config/Config";
import "./CreateProject.prefix.css";
import { ImportPage } from "./Import/Import";
import { useImportPage } from "./Import/useImportPage";
import { useDraftProject } from "./utils/useDraftProject";
import { ProjectName, useProjectNameForm } from "./ProjectNameStep";
import { useFormValue } from "@humansignal/app-common/forms";

export const CreateProject = ({ onClose }) => {
  const [step, _setStep] = React.useState("name"); // name | import | config
  const [waiting, setWaitingStatus] = React.useState(false);

  const { project, setProject: updateProject } = useDraftProject();
  const history = useHistory();
  const api = useAPI();

  // Whether the API refused the name as it was left: the project cannot be saved until it changes.
  const [error, setError] = React.useState(false);
  const [sample, setSample] = React.useState(null);

  const setStep = React.useCallback((step) => {
    _setStep(step);
    const eventNameMap = {
      name: "project_name",
      import: "data_import",
      config: "labeling_setup",
    };
    __lsa(`create_project.tab.${eventNameMap[step]}`);
  }, []);

  const { columns, uploading, uploadDisabled, finishUpload, pageProps, uploadSample } = useImportPage(project, sample);

  const rootClass = cn("create-project");
  const tabClass = rootClass.elem("tab");
  const steps = {
    name: <span className={tabClass.mod({ disabled: !!error }).toClassName()}>Project Name</span>,
    import: <span className={tabClass.mod({ disabled: uploadDisabled }).toClassName()}>Data Import</span>,
    config: "Labeling Setup",
  };

  const create = async ({ title, description }) => {
    // First, persist project with label_config so import/reimport validates against it
    const response = await api.callApi("updateProject", {
      params: {
        pk: project.id,
      },
      body: { title, description, label_config: project?.label_config ?? "<View></View>", is_draft: false },
    });

    if (response === null) return null;

    const imported = await finishUpload();

    if (!imported) return null;

    setWaitingStatus(true);

    if (sample) await uploadSample(sample);

    __lsa("create_project.create", { sample: sample?.url });

    setWaitingStatus(false);

    history.push(`/projects/${response.id}/data`);
    return response;
  };
  const createRef = React.useRef(create);
  createRef.current = create;
  const form = useProjectNameForm((values) => createRef.current(values));
  const name = useFormValue(form, "title");

  // A new name is no longer the refused one: its error goes with it.
  React.useEffect(() => {
    setError(false);
    form.clearError("title");
  }, [name]);

  // Once the draft project is loaded, its title is the starting name.
  React.useEffect(() => {
    if (project && !form.getValues().title) form.setValue("title", project.title ?? "");
  }, [project]);

  const onCreate = () => form.submit();

  const onSaveName = async () => {
    if (error || !project) return;
    const res = await api.callApi("updateProjectRaw", {
      params: {
        pk: project.id,
      },
      body: {
        title: form.getValues().title,
      },
    });

    if (res.ok) {
      form.clearError("title");
      return;
    }
    const err = await res.json();
    const message = err.validation_errors?.title;

    if (message) {
      form.setError("title", Array.isArray(message) ? message.join(" ") : String(message));
      setError(true);
    }
  };

  const onDelete = React.useCallback(() => {
    const performClose = async () => {
      setWaitingStatus(true);
      if (project)
        await api.callApi("deleteProject", {
          params: {
            pk: project.id,
          },
        });
      setWaitingStatus(false);
      updateProject(null);
      onClose?.();
    };
    performClose();
  }, [project]);

  // Escape discards the draft. It is handled on the document, after the editors and dropdowns inside have
  // had the chance to use it (they stop it from bubbling); onEscapeKeyDown keeps ModalWindow from closing first.
  const onDeleteRef = React.useRef(onDelete);
  onDeleteRef.current = onDelete;
  React.useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onDeleteRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <ModalWindow
      open
      onOpenChange={() => {}}
      title="Create Project"
      hideHeader
      size="fullscreen"
      // Focus the dialog itself, not its first button (Cancel), so Enter does nothing on open.
      onOpenAutoFocus={(e) => e.preventDefault()}
      onEscapeKeyDown={(e) => e.preventDefault()}
      showCloseButton={false}
      closeOnScrimClick={false}
      bodyClassName="flex min-h-0 flex-col p-0"
      dataTestId="create-project-modal"
    >
      <div className={rootClass}>
        <div className={rootClass.elem("header").toClassName()}>
          <h1>Create Project</h1>
          <ToggleItems items={steps} active={step} onSelect={setStep} />

          <Space>
            <Button
              variant="negative"
              look="outlined"
              onClick={onDelete}
              waiting={waiting}
              aria-label="Cancel project creation"
            >
              Cancel
            </Button>
            <Button
              onClick={onCreate}
              waiting={waiting || uploading || form.isSubmitting}
              waitingClickable={false}
              disabled={!project || uploadDisabled || error}
            >
              Save
            </Button>
          </Space>
        </div>
        <ProjectName form={form} onSaveName={onSaveName} show={step === "name"} />
        <ImportPage
          project={project}
          show={step === "import"}
          sample={sample}
          onSampleDatasetSelect={setSample}
          {...pageProps}
        />
        <ConfigPage
          project={project}
          onUpdate={(config) => {
            updateProject({ ...project, label_config: config });
          }}
          show={step === "config"}
          columns={columns}
          disableSaveButton={true}
        />
      </div>
    </ModalWindow>
  );
};
