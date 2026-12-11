import { z } from "zod";
import { Card, Typography } from "@humansignal/ui";
import { createTitleFromSegments, useUpdatePageTitle } from "@humansignal/core";
import { useContext, useEffect, useState } from "react";
import {
  Form,
  FormActions,
  formDependent,
  FormMessage,
  FormSection,
  FormSelect,
  FormTextArea,
  FormToggle,
  settingsSaved,
  useAppForm,
  useFormValue,
} from "@humansignal/app-common/forms";
import { useAPI } from "../../providers/ApiProvider";
import { ProjectContext } from "../../providers/ProjectProvider";

type Project = {
  id: number;
  title?: string;
  show_instruction?: boolean;
  expert_instruction?: string;
  show_collab_predictions?: boolean;
  model_version?: string | null;
};

type ModelOption = { value: string; label: string; group: string };

const schema = z.object({
  show_instruction: z.boolean(),
  expert_instruction: z.string(),
  show_collab_predictions: z.boolean(),
  model_version: z.string().nullable(),
});

/** The live models and the stored prediction sets of the project, as options of one Select. */
const useModelVersionOptions = (projectId: number, enabled: boolean) => {
  const api = useAPI();
  const [state, setState] = useState<{ loading: boolean; options: ModelOption[] }>({ loading: true, options: [] });

  useEffect(() => {
    if (!enabled || !projectId) return;
    let current = true;
    setState((previous) => ({ ...previous, loading: true }));
    api
      .callApi<any>("projectModelVersions", {
        params: { pk: projectId, extended: true, include_live_models: true },
      })
      .then((versions) => {
        if (!current) return;
        const live = (versions?.live ?? []).map((item: any) => ({
          group: "Models",
          value: item.title,
          label: `${item.title} (${item.readable_state})`,
        }));
        const stored = (versions?.static ?? []).map((item: any) => ({
          group: "Predictions",
          value: item.model_version,
          label: `${item.model_version} (${item.count} predictions)`,
        }));
        setState({ loading: false, options: [...live, ...stored] });
      });
    return () => {
      current = false;
    };
  }, [api, enabled, projectId]);

  return state;
};

export const AnnotationSettings = () => {
  const context = useContext(ProjectContext);
  const project = context.project as Project;
  const { fetchProject } = context;

  useUpdatePageTitle(createTitleFromSegments([project?.title, "Annotation Settings"]));

  const form = useAppForm({
    schema,
    values: {
      show_instruction: Boolean(project.show_instruction),
      expert_instruction: project.expert_instruction ?? "",
      show_collab_predictions: Boolean(project.show_collab_predictions),
      model_version: project.model_version || null,
    },
    action: "updateProject",
    params: { pk: project.id },
    // The model is part of the request only while predictions prelabel tasks, as its field shows only then.
    prepareData: ({ model_version, ...values }) =>
      values.show_collab_predictions ? { ...values, model_version: model_version ?? "" } : values,
    ...settingsSaved,
    onSuccess: () => fetchProject(project.id, true),
  });
  const usePredictions = useFormValue(form, "show_collab_predictions");
  const models = useModelVersionOptions(project.id, Boolean(usePredictions));

  return (
    <div className="flex w-full max-w-[40rem] flex-col gap-wide">
      <Typography variant="headline" size="medium">
        Annotation Settings
      </Typography>
      <Card>
        <Card.Content>
          <Form form={form}>
            <FormSection
              nested
              title="Labeling Instructions"
              description="Write instructions to help users complete labeling tasks. The instruction field supports HTML markup and it allows use of images, iframes (pdf)."
            >
              <FormToggle form={form} name="show_instruction" label="Show before labeling" />
              <FormTextArea form={form} name="expert_instruction" aria-label="Labeling instructions" rows={5} />
            </FormSection>
            <FormSection nested title="Prelabeling">
              <FormToggle
                form={form}
                name="show_collab_predictions"
                label="Use predictions to prelabel tasks"
                description="Enable and select which set of predictions to use for prelabeling."
              />
              {usePredictions && (
                <div className={formDependent}>
                  <FormSelect
                    form={form}
                    name="model_version"
                    label="Select which predictions or which model you want to use:"
                    options={models.options}
                    groupBy="group"
                    isLoading={models.loading}
                    disabled={!models.loading && models.options.length === 0}
                    placeholder={
                      !models.loading && models.options.length === 0
                        ? "No model or predictions available"
                        : "Please select model or predictions"
                    }
                  />
                </div>
              )}
            </FormSection>
            <FormMessage />
            <FormActions data-testid="annotation-settings-save-button" />
          </Form>
        </Card.Content>
      </Card>
    </div>
  );
};

AnnotationSettings.title = "Annotation";
AnnotationSettings.path = "/annotation";
