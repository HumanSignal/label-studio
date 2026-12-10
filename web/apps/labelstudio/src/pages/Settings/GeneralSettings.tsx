import { z } from "zod";
import { Badge, Card, ColorSwatchGroup, Radio, Tooltip, Typography } from "@humansignal/ui";
import { SparkleIcon } from "@humansignal/icons";
import { useContext } from "react";
import {
  Form,
  FormActions,
  FormControl,
  FormInput,
  FormMessage,
  FormRadioGroup,
  FormTextArea,
  settingsSaved,
  useAppForm,
} from "@humansignal/app-common/forms";
import projectColors from "../../config/project-colors.json";
import { ProjectContext } from "../../providers/ProjectProvider";
import { cn } from "../../utils/bem";
import { HeidiTips } from "../../components/HeidiTips/HeidiTips";
import { WorkspacePlaceholder } from "../../components/WorkspacePlaceholder/WorkspacePlaceholder";
import { FF_LSDV_E_297, isFF } from "../../utils/feature-flags";
import { createURL } from "../../components/HeidiTips/utils";

// The preset project colours: stored values the API saves as they are, not styling.
const COLORS: { value: string; name: string }[] = projectColors;

const SAMPLINGS = [
  { value: "Sequential sampling", label: "Sequential sampling", description: "Tasks are ordered by Task ID" },
  { value: "Uniform sampling", label: "Random sampling", description: "Tasks are chosen with uniform random" },
];

const schema = z.object({
  title: z.string(),
  description: z.string(),
  color: z.string(),
  sampling: z.string(),
});

type Project = {
  id: number;
  title?: string;
  description?: string;
  color?: string;
  sampling?: string;
};

export const GeneralSettings = () => {
  const context = useContext(ProjectContext);
  const project = context.project as Project;
  const { fetchProject } = context;
  const enterpriseHints = isFF(FF_LSDV_E_297);

  const form = useAppForm({
    schema,
    values: {
      title: project.title ?? "",
      description: project.description ?? "",
      color: project.color ?? "",
      sampling: project.sampling ?? "",
    },
    action: "updateProject",
    params: { pk: project.id },
    ...settingsSaved,
    onSuccess: () => {
      if (project.id) fetchProject(project.id, true);
    },
  });

  return (
    <div className={cn("general-settings").toClassName()}>
      <div className={cn("general-settings").elem("wrapper").toClassName()}>
        <Typography variant="headline" size="medium" className="mb-tight">
          General Settings
        </Typography>
        <Card className="w-full max-w-[40rem]">
          <Card.Content>
            <Form form={form}>
              <FormInput form={form} name="title" label="Project Name" />
              <FormTextArea form={form} name="description" label="Description" rows={5} />
              {enterpriseHints && <WorkspacePlaceholder experiment="project_settings_tip" />}
              <FormControl form={form} name="color" label="Color">
                {({ value, onChange, "aria-describedby": describedBy }) => (
                  <ColorSwatchGroup
                    aria-label="Color"
                    aria-describedby={describedBy}
                    presets={COLORS}
                    allowCustom={false}
                    value={value}
                    onValueChange={onChange}
                  />
                )}
              </FormControl>
              <FormRadioGroup form={form} name="sampling" label="Task Sampling">
                {SAMPLINGS.map(({ value, label, description }) => (
                  <Radio key={value} value={value} label={label} description={description} />
                ))}
                {enterpriseHints && (
                  <Radio
                    value=""
                    disabled
                    label={
                      <span className="inline-flex items-center gap-tightest">
                        Uncertainty sampling
                        <Tooltip title="Available on Label Studio Enterprise">
                          <Badge variant="enterprise" icon={<SparkleIcon />} size="small" look="ghost" />
                        </Tooltip>
                      </span>
                    }
                    description={
                      <>
                        Tasks are chosen according to model uncertainty score (active learning mode).{" "}
                        <a
                          target="_blank"
                          href={createURL("https://docs.humansignal.com/guide/active_learning", {
                            experiment: "project_settings_workspace",
                            treatment: "workspaces",
                          })}
                          rel="noreferrer"
                        >
                          Learn more
                        </a>
                      </>
                    }
                  />
                )}
              </FormRadioGroup>
              <FormMessage />
              <FormActions data-testid="general-settings-save-button" />
            </Form>
          </Card.Content>
        </Card>
      </div>
      {enterpriseHints && <HeidiTips collection="projectSettings" />}
    </div>
  );
};

GeneralSettings.menuItem = "General";
GeneralSettings.path = "/";
GeneralSettings.exact = true;
