import { useEffect, useMemo, useRef, useState } from "react";
import { ModalWindow, Stepper, type StepperStep } from "@humansignal/ui";
import { Form, FormMessage, useAppForm, useFormValues } from "../../forms";
import { emitAppCommonEvent } from "../../utils/appCommonTelemetry";
import { FormFooter, type WizardIntent } from "./components/form-footer";
import { isOk, useStorageApi } from "./hooks/useStorageApi";
import { type StepKind, wizardSchema } from "./schemas";
import { PreviewStep, ProviderDetailsStep, ProviderSelectionStep, ReviewStep } from "./Steps";
import type { ProviderConfig } from "./types/provider";
import {
  createValues,
  editValues,
  resetsConnection,
  type StorageFile,
  type StorageTarget,
  type StorageValues,
} from "./values";

interface StorageProviderFormProps {
  onSubmit: () => void;
  target?: StorageTarget;
  project?: any;
  storage?: any;
  title?: string;
  /** @deprecated The providers describe themselves; the list of types is not read. */
  storageTypes?: { title: string; name: string }[];
  providers: Record<string, ProviderConfig>;
  /** Starting values per provider, over the provider's own defaults. */
  defaultValues?: Record<string, Record<string, any>>;
  onClose?: () => void;
  open?: boolean;
  dataTestId?: string;
}

const STEP_TITLES: Record<StepKind, string> = {
  provider: "Select Provider",
  connection: "Configure Connection",
  preview: "Import Settings & Preview",
  review: "Review & Confirm",
};

/** A stored storage keeps its provider; only an import storage previews and reviews what it will bring in. */
const stepsFor = (isEditMode: boolean, target: StorageTarget): StepKind[] => [
  ...(isEditMode ? [] : (["provider"] as const)),
  "connection",
  ...(target === "import" ? (["preview", "review"] as const) : []),
];

/** What the dialog says under its title: the dialog has no heading of its own for the step. */
const stepDescription = (step: StepKind, config?: ProviderConfig) =>
  ({
    provider: "Select the cloud storage service where your data is stored",
    connection: config?.description.trim(),
    preview: "Set up filters for your files and preview what will be synchronized",
    review: "Review your connection details and confirm to start importing",
  })[step];

const formatSize = (bytes: number) => {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
};

export const StorageProviderForm = ({
  onSubmit,
  target: givenTarget,
  project,
  storage,
  title,
  providers,
  defaultValues,
  onClose = () => {},
  open = true,
  dataTestId,
}: StorageProviderFormProps) => {
  const isEditMode = Boolean(storage);
  const target = givenTarget || "import";
  const steps = useMemo(() => stepsFor(isEditMode, target), [isEditMode, target]);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];
  const currentStep = useRef(step);
  currentStep.current = step;

  const [connectionChecked, setConnectionChecked] = useState(false);
  const [filesPreview, setFilesPreview] = useState<StorageFile[] | null>(null);
  const intent = useRef<WizardIntent | null>(null);
  const [running, setRunning] = useState<WizardIntent | null>(null);

  const [initialValues] = useState<StorageValues>(() => {
    if (storage) return editValues(storage, providers[storage.type || storage.provider || "s3"], project);
    const first = providers.s3 ?? Object.values(providers).find((provider) => !provider.disabled);
    return first ? createValues(first, project, defaultValues?.[first.name]) : { project, provider: "" };
  });
  const schema = useMemo(
    () => wizardSchema({ providers, isEditMode, target, step: () => currentStep.current }),
    [providers, isEditMode, target],
  );
  const api = useStorageApi({ target: givenTarget, storage, project, providers });

  const telemetry = (values: StorageValues) => ({
    surface: "project_setup",
    provider: values.provider ?? null,
    target: givenTarget,
    project_id: project ?? null,
  });

  const form = useAppForm<StorageValues, StorageValues>({
    schema,
    defaultValues: initialValues,
    // Every footer button submits the form, so each one acts on valid values only.
    onSubmit: async (values) => {
      const isLast = stepIndex === steps.length - 1;
      const forward: WizardIntent = isLast ? (target === "export" ? "save" : "saveSync") : "next";
      // Enter in a field submits with no button pressed: it does what the footer allows at this point.
      const needsConnection = step === "connection" && !isEditMode && !connectionChecked;
      const wanted = intent.current ?? (needsConnection ? "test" : forward);
      if (step === "provider" && providers[values.provider]?.disabled) return undefined;
      setRunning(wanted);
      try {
        switch (wanted) {
          case "next":
            setStepIndex((index) => Math.min(index + 1, steps.length - 1));
            return undefined;
          case "test": {
            let result: Awaited<ReturnType<typeof api.test>> = null;
            try {
              result = await api.test(values);
              return result;
            } finally {
              setConnectionChecked(isOk(result));
              emitAppCommonEvent("storage_connection_tested", {
                ...telemetry(values),
                success: isOk(result),
                status: result?.$meta?.status ?? null,
              });
            }
          }
          case "preview": {
            const result = await api.preview(values);
            setFilesPreview(isOk(result) && Array.isArray(result?.files) ? (result.files as StorageFile[]) : null);
            return result;
          }
          default: {
            const sync = wanted === "saveSync";
            const result = await api.save(values, sync);
            emitAppCommonEvent("storage_saved", {
              ...telemetry(values),
              edit: isEditMode,
              sync: sync && target !== "export",
              success: isOk(result),
            });
            if (isOk(result)) {
              onSubmit();
              onClose();
            }
            return result;
          }
        }
      } finally {
        setRunning(null);
      }
    },
  });

  const values = useFormValues(form);
  const config: ProviderConfig | undefined = providers[values.provider];

  // A new storage takes its provider's defaults when the provider changes. Any other change puts a tested
  // connection and a loaded preview out of date, unless the field says it does not touch the connection.
  const previous = useRef(values);
  useEffect(() => {
    const before = previous.current;
    previous.current = values;
    if (before === values) return;

    if (!isEditMode && before.provider !== values.provider) {
      const next = providers[values.provider];
      if (next) form.reset(createValues(next, project, defaultValues?.[next.name], values));
    }

    const changed = [...new Set([...Object.keys(before), ...Object.keys(values)])].filter(
      (key) => before[key] !== values[key],
    );
    if (changed.some((key) => resetsConnection(key, providers[values.provider]))) {
      setConnectionChecked(false);
      setFilesPreview(null);
    }
  }, [values]);

  const run = (wanted: WizardIntent) => {
    intent.current = wanted;
    void form.submit().finally(() => {
      intent.current = null;
    });
  };

  // A provider's title may break over two lines on its card; in the dialog title it is one line.
  const providerName = step === "provider" ? null : config?.title.replace(/\s+/g, " ").trim();

  const stepperSteps = useMemo(
    (): StepperStep[] =>
      steps.map((kind, index) => ({
        id: `storage-step-${index}`,
        label: STEP_TITLES[kind],
        completed: index < stepIndex,
        canNavigate: isEditMode || index < stepIndex,
      })),
    [steps, stepIndex, isEditMode],
  );

  return (
    <ModalWindow
      open={open}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      // Once a provider is chosen the title names it, so every later step says which storage it is for.
      title={providerName ? `${title}: ${providerName}` : title}
      description={stepDescription(step, config)}
      size="large"
      closeOnScrimClick={false}
      dataTestId={dataTestId}
      footer={
        <FormFooter
          step={step}
          isFirstStep={stepIndex === 0}
          isLastStep={stepIndex === steps.length - 1}
          isEditMode={isEditMode}
          target={target}
          connectionChecked={connectionChecked}
          previewLoaded={filesPreview !== null}
          running={form.isSubmitting ? running : null}
          isProviderDisabled={Boolean(config?.disabled)}
          onPrevious={() => setStepIndex((index) => Math.max(index - 1, 0))}
          onIntent={run}
        />
      }
    >
      <Form form={form} autoComplete="off">
        <div className="flex justify-center">
          <Stepper
            aria-label="Storage setup progress"
            className="w-auto"
            steps={stepperSteps}
            currentStepIndex={stepIndex}
            onStepSelect={(index) => (isEditMode || index <= stepIndex) && setStepIndex(index)}
            data-testid="storage-provider-form-stepper"
          />
        </div>

        {step === "provider" && (
          <ProviderSelectionStep
            form={form}
            providers={providers}
            onPick={(provider) => emitAppCommonEvent("storage_provider_selected", telemetry({ ...values, provider }))}
          />
        )}
        {step === "connection" && (
          <ProviderDetailsStep
            form={form}
            provider={values.provider}
            config={config}
            isEditMode={isEditMode}
            target={target}
          />
        )}
        {step === "preview" && (
          <PreviewStep form={form} type={values.provider} filesPreview={filesPreview} formatSize={formatSize} />
        )}
        {step === "review" && (
          <ReviewStep form={form} config={config} filesPreview={filesPreview} formatSize={formatSize} />
        )}

        <FormMessage />
      </Form>
    </ModalWindow>
  );
};
