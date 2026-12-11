import { z } from "zod";
import type { FieldDefinition, ProviderConfig } from "./types/common";
import { assembleSchema } from "./types/provider";
import { type StorageTarget, type StorageValues, valueFields, withoutEmptySecrets } from "./values";

export type StepKind = "provider" | "connection" | "preview" | "review";

/** The schema of one provider's connection: its own fields plus the ones every storage has. */
export const getProviderSchema = (config: ProviderConfig | undefined, isEditMode = false, target?: StorageTarget) => {
  if (!config) return z.object({});

  const commonFields: FieldDefinition[] = [
    {
      name: "title",
      type: "text",
      label: "Storage Title",
      required: true,
      schema: z.string().min(1, "Storage title is required"),
    },
  ];

  const exportFields: FieldDefinition[] =
    target === "export"
      ? [
          {
            name: "can_delete_objects",
            type: "toggle",
            label: "Can delete objects from storage",
            schema: z.boolean().default(false),
          },
        ]
      : [];

  const providerFields = valueFields(config).filter((field) => !target || !field.target || field.target === target);

  return assembleSchema([...commonFields, ...exportFields, ...providerFields], isEditMode);
};

type WizardSchemaOptions = {
  providers: Record<string, ProviderConfig>;
  isEditMode: boolean;
  target: StorageTarget;
  /** The step on screen when the form is validated. */
  step: () => StepKind;
};

/**
 * The wizard's schema. It reads the provider from the values it validates, so one form serves every provider:
 * choosing a provider only needs one chosen, every later step needs the provider's connection to be valid.
 * The values pass through as they are, so the request sends what the form holds.
 */
export const wizardSchema = ({ providers, isEditMode, target, step }: WizardSchemaOptions) =>
  z.looseObject({}).superRefine((data, ctx) => {
    const values = data as StorageValues;
    if (!values.provider) {
      ctx.addIssue({ code: "custom", path: ["provider"], message: "Please select a storage provider" });
      return;
    }
    if (step() === "provider") return;

    const config = providers[values.provider];
    const checked = isEditMode ? withoutEmptySecrets(values, config) : values;
    const result = getProviderSchema(config, isEditMode, target).safeParse(checked);
    if (result.success) return;

    const seen = new Set<string>();
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (seen.has(path)) continue;
      seen.add(path);
      ctx.addIssue({ code: "custom", path: issue.path as (string | number)[], message: issue.message });
    }
  });
