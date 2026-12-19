import type { FC } from "react";
import { Radio } from "@humansignal/ui";
import { FormRadioGroup, FormSection, useFormValue, formStack } from "../../../forms";
import type { ProviderConfig } from "../types/common";
import type { StorageForm } from "../values";

interface ProviderSelectionStepProps {
  form: StorageForm;
  providers: Record<string, ProviderConfig>;
  /** Called on every click of a provider card, the selected one included. */
  onPick?: (provider: string) => void;
}

/** A provider that is listed but cannot be used says why in its first message. */
const UnavailableNotice = ({ provider }: { provider: ProviderConfig }) => {
  const message = provider.fields.find((field) => field.type === "message");
  if (!message || message.type !== "message") return null;
  const Content = typeof message.content === "function" ? (message.content as FC) : null;
  return Content ? <Content /> : (message.content as JSX.Element);
};

export const ProviderSelectionStep = ({ form, providers, onPick }: ProviderSelectionStepProps) => {
  const selected = providers[useFormValue(form, "provider")];

  return (
    <div className={formStack}>
      <FormRadioGroup form={form} name="provider" variant="card" label="Storage Provider" required>
        {Object.values(providers).map((provider) => {
          const Icon = provider.icon;
          return (
            <Radio
              key={provider.name}
              value={provider.name}
              label={provider.title}
              // The badge sits under the name with a little more room than a line of text would.
              description={
                provider.badge ? <span className="mt-tighter inline-flex">{provider.badge}</span> : undefined
              }
              icon={Icon ? <Icon className="h-8 w-8" /> : undefined}
              data-testid={`storage-provider-${provider.name}`}
              onClick={() => onPick?.(provider.name)}
            />
          );
        })}
      </FormRadioGroup>

      {selected?.disabled && <UnavailableNotice provider={selected} />}
    </div>
  );
};
