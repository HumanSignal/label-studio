import { useCallback, useContext, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { Button, Typography, Spinner, EmptyState, Card, ModalWindow } from "@humansignal/ui";
import { useUpdatePageTitle, createTitleFromSegments } from "@humansignal/core";
import { ArrowSquareOutIcon, GraphIcon } from "@humansignal/icons";
import { useAPI } from "../../../providers/ApiProvider";
import { ProjectContext } from "../../../providers/ProjectProvider";
import { MachineLearningList } from "./MachineLearningList";
import { CustomBackendDialog } from "./Forms";
import { ModelTrainingSection } from "./ModelTrainingSection";
import { TestRequest } from "./TestRequest";
import { StartModelTraining } from "./StartModelTraining";
import "./MachineLearningSettings.prefix.css";

export const MachineLearningSettings = () => {
  const api = useAPI();
  const { project, fetchProject } = useContext(ProjectContext);
  const [backends, setBackends] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useUpdatePageTitle(createTitleFromSegments([project?.title, "Model Settings"]));

  const fetchBackends = useCallback(async () => {
    setLoading(true);
    const models = await api.callApi("mlBackends", {
      params: {
        project: project.id,
        include_static: true,
      },
    });

    if (models) setBackends(models);
    setLoading(false);
    setLoaded(true);
  }, [project, setBackends]);

  // One dialog at a time: start training, test request, or the connect/edit form.
  const [mlDialog, setMlDialog] = useState(null);
  const closeMlDialog = () => setMlDialog(null);
  const startTrainingModal = useCallback((backend) => setMlDialog({ kind: "train", backend }), []);
  const showRequestModal = useCallback((backend) => setMlDialog({ kind: "test", backend }), []);
  const showMLFormModal = useCallback((backend) => setMlDialog({ kind: "form", backend }), []);

  useEffect(() => {
    if (project.id) {
      fetchBackends();
    }
  }, [project.id]);

  return (
    <section>
      <div className="w-[42rem]">
        <Typography variant="headline" size="medium" className="mb-base">
          Model
        </Typography>
        {loading && <Spinner />}
        {loaded && backends.length === 0 && (
          <Card size="compact" title="" className="bg-primary-background border-primary-border-subtler p-base">
            <EmptyState
              size="medium"
              variant="primary"
              icon={<GraphIcon weight="bold" />}
              title="Let's connect your first model"
              description="Connect a machine learning model to generate live predictions for your project. Compare predictions, accelerate labeling with automatic prelabeling, and direct your team to the most impactful tasks through active learning."
              actions={
                <Button
                  variant="primary"
                  look="filled"
                  onClick={() => showMLFormModal()}
                  aria-label="Add machine learning model"
                >
                  Connect Model
                </Button>
              }
              footer={
                !window.APP_SETTINGS?.whitelabel_is_active && (
                  <Typography variant="label" size="small" className="text-primary-link">
                    <a
                      href="https://labelstud.io/guide/ml"
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="ml-help-link"
                      aria-label="Learn more about machine learning models (opens in new window)"
                      className="inline-flex items-center gap-tighter hover:underline"
                    >
                      Learn more
                      <ArrowSquareOutIcon size={16} weight="bold" />
                    </a>
                  </Typography>
                )
              }
            />
          </Card>
        )}
        <MachineLearningList
          onEdit={(backend) => showMLFormModal(backend)}
          onTestRequest={(backend) => showRequestModal(backend)}
          onStartTraining={(backend) => startTrainingModal(backend)}
          fetchBackends={fetchBackends}
          backends={backends}
        />

        {backends.length > 0 && (
          <div className="my-wide">
            <Typography size="small" className="text-neutral-content-subtler">
              A connected model has been detected! If you wish to fetch predictions from this model, please follow these
              steps:
            </Typography>
            <Typography size="small" className="text-neutral-content-subtler mt-base">
              1. Navigate to the <i>Data Manager</i>.
            </Typography>
            <Typography size="small" className="text-neutral-content-subtler mt-tighter">
              2. Select the desired tasks.
            </Typography>
            <Typography size="small" className="text-neutral-content-subtler mt-tighter">
              3. Click on <i>Batch predictions</i> from the <i>Actions</i> menu.
            </Typography>
            <Typography size="small" className="text-neutral-content-subtler mt-base">
              If you want to use the model predictions for prelabeling, please configure this in the{" "}
              <NavLink to="annotation" className="hover:underline">
                Annotation settings
              </NavLink>
              .
            </Typography>
          </div>
        )}

        {backends.length > 0 && <ModelTrainingSection project={project} onSaved={() => fetchProject()} />}
      </div>
      <ModalWindow
        open={mlDialog?.kind === "train" || mlDialog?.kind === "test"}
        onOpenChange={(open) => !open && closeMlDialog()}
        title={mlDialog?.kind === "train" ? "Start Model Training" : "Test Request"}
        size="medium"
        dataTestId="ml-settings-modal"
      >
        {mlDialog?.kind === "train" && <StartModelTraining backend={mlDialog.backend} />}
        {mlDialog?.kind === "test" && <TestRequest backend={mlDialog.backend} />}
      </ModalWindow>
      {mlDialog?.kind === "form" && (
        <CustomBackendDialog
          open
          action={mlDialog.backend ? "updateMLBackend" : "addMLBackend"}
          backend={mlDialog.backend}
          project={project}
          onClose={closeMlDialog}
          onSubmit={() => {
            fetchBackends();
            closeMlDialog();
          }}
        />
      )}
    </section>
  );
};

MachineLearningSettings.title = "Model";
MachineLearningSettings.path = "/ml";
