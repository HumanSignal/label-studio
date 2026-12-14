import { EnterpriseBadge, Field, Select } from "@humansignal/ui";
import { createURL } from "../HeidiTips/utils";

const WORKSPACES_DOCS = "https://docs.humansignal.com/guide/manage_projects#Create-workspaces-to-organize-projects";

/**
 * The Enterprise workspace field, shown disabled as a hint of what Enterprise adds. It holds no value, so it is
 * never part of a form's data. `experiment` tags the docs link for the tips experiment of the page it is on.
 */
export const WorkspacePlaceholder = ({ experiment }: { experiment: string }) => (
  <Field
    label={
      <span className="inline-flex items-center gap-tight">
        Workspace
        <EnterpriseBadge size="small" />
      </span>
    }
    description={
      <>
        Simplify project management by organizing projects into workspaces.{" "}
        <a
          target="_blank"
          href={createURL(WORKSPACES_DOCS, { experiment, treatment: "simplify_project_management" })}
          rel="noreferrer"
          className="underline hover:no-underline"
        >
          Learn more
        </a>
      </>
    }
  >
    <Select placeholder="Select an option" disabled options={[]} />
  </Field>
);
