import { Message } from "@humansignal/ui";
import { FormInput, FormSection, FormToggle, formStack } from "../../../forms";
import { ProviderForm } from "../components/provider-form";
import type { ProviderConfig } from "../types/common";
import type { StorageForm, StorageTarget } from "../values";

interface ProviderDetailsStepProps {
  form: StorageForm;
  /** The chosen provider's name, for the message when it is not one the wizard knows. */
  provider?: string;
  config?: ProviderConfig;
  isEditMode?: boolean;
  target?: StorageTarget;
}

export const ProviderDetailsStep = ({
  form,
  provider,
  config,
  isEditMode = false,
  target,
}: ProviderDetailsStepProps) => {
  if (!config) {
    return <Message variant="negative">{provider ? `Unknown provider: ${provider}` : "No provider selected"}</Message>;
  }

  return (
    <div className={formStack}>
      <FormInput
        form={form}
        name="title"
        label="Storage Title"
        description="This name will help you identify this connection in your project"
        placeholder="Enter a descriptive name (e.g., 'Legal Documents', 'Training Data')"
        required
      />

      <ProviderForm form={form} provider={config} isEditMode={isEditMode} target={target} />

      {target === "export" && (
        <FormToggle
          form={form}
          name="can_delete_objects"
          label="Can delete objects from storage"
          description="If unchecked, annotations will not be deleted from storage"
        />
      )}
    </div>
  );
};
