import { z } from "zod";
import { type AppForm, Form, FormInput, FormMessage, FormTextArea, useAppForm } from "@humansignal/app-common/forms";
import { HeidiTips } from "../../components/HeidiTips/HeidiTips";
import { WorkspacePlaceholder } from "../../components/WorkspacePlaceholder/WorkspacePlaceholder";
import { FF_LSDV_E_297, isFF } from "../../utils/feature-flags";
import { cn } from "../../utils/bem";

const schema = z.object({
  title: z.string(),
  description: z.string(),
});

export type ProjectNameValues = z.output<typeof schema>;
export type ProjectNameForm = AppForm<z.input<typeof schema>, ProjectNameValues>;

/**
 * The name and description of the project being created. Saving creates the project: `create` runs the whole
 * creation (data import and sample included) and returns the API result of the project update, or null when the
 * global error dialog already showed what went wrong.
 */
export const useProjectNameForm = (create: (values: ProjectNameValues) => Promise<unknown>): ProjectNameForm =>
  useAppForm({
    schema,
    defaultValues: { title: "", description: "" },
    onSubmit: create,
  });

type ProjectNameProps = {
  form: ProjectNameForm;
  /** Saves the name as it is left, so a name the API refuses shows before the project is created. */
  onSaveName: () => void;
  show?: boolean;
};

export const ProjectName = ({ form, onSaveName, show = true }: ProjectNameProps) =>
  !show ? null : (
    <Form form={form} className={cn("project-name").toClassName()}>
      <div onBlur={onSaveName}>
        <FormInput form={form} name="title" id="project_name" label="Project Name" className="project-title" />
      </div>
      <FormTextArea
        form={form}
        name="description"
        id="project_description"
        label="Description"
        placeholder="Optional description of your project"
        rows={4}
        className="project-description"
      />
      {isFF(FF_LSDV_E_297) && (
        <>
          <WorkspacePlaceholder experiment="project_creation_dropdown" />
          <HeidiTips collection="projectCreation" />
        </>
      )}
      <FormMessage />
    </Form>
  );
