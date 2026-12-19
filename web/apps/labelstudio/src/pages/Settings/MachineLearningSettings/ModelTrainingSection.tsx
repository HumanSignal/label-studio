import { z } from "zod";
import { Card } from "@humansignal/ui";
import {
  Form,
  FormActions,
  FormMessage,
  FormSection,
  FormToggle,
  settingsSaved,
  useAppForm,
} from "@humansignal/app-common/forms";

type Project = { id: number; start_training_on_annotation_update?: boolean };

const schema = z.object({ start_training_on_annotation_update: z.boolean() });

/** Whether connected models get a /train request on each annotation submission. */
export const ModelTrainingSection = ({ project, onSaved }: { project: Project; onSaved: () => void }) => {
  const form = useAppForm({
    schema,
    values: { start_training_on_annotation_update: Boolean(project.start_training_on_annotation_update) },
    action: "updateProject",
    params: { pk: project.id },
    ...settingsSaved,
    onSuccess: onSaved,
  });

  return (
    <Card id="model-training-section">
      <Card.Content>
        <Form form={form}>
          <FormSection title="Configuration">
            <FormToggle
              form={form}
              name="start_training_on_annotation_update"
              label="Start model training on annotation submission"
              description="This option will send a request to /train with information about annotations. You can use this to enable an Active Learning loop. You can also manually start training through model menu in its card."
            />
          </FormSection>
          <FormMessage />
          <FormActions data-testid="ml-settings-save-button" />
        </Form>
      </Card.Content>
    </Card>
  );
};
