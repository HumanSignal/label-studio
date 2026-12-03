import { Message, Typography } from "@humansignal/ui";
import { FormSection, useFormValues, formStack } from "../../../forms";
import type { ProviderConfig } from "../types/common";
import type { StorageFile, StorageForm } from "../values";

interface ReviewStepProps {
  form: StorageForm;
  config?: ProviderConfig;
  filesPreview?: StorageFile[] | null;
  formatSize: (bytes: number) => string;
}

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-w-0 flex-col gap-tightest">
    <Typography variant="body" size="small" className="text-neutral-content-subtler">
      {label}
    </Typography>
    <Typography variant="label" size="medium">
      {value}
    </Typography>
  </div>
);

/** The preview ends with a row without a key when the storage holds more files than the preview lists. */
const summarize = (files: StorageFile[], formatSize: (bytes: number) => string) => {
  const hasMore = files[files.length - 1]?.key === null;
  const listed = hasMore ? files.slice(0, -1) : files;
  const bytes = listed.reduce((sum, file) => sum + (file.size || 0), 0);
  return {
    count: hasMore ? `More than ${listed.length} files` : `${listed.length} files`,
    size: hasMore ? `More than ${formatSize(bytes)}` : formatSize(bytes),
  };
};

export const ReviewStep = ({ form, config, filesPreview, formatSize }: ReviewStepProps) => {
  const values = useFormValues(form);
  const summary = filesPreview ? summarize(filesPreview, formatSize) : null;

  return (
    <div className={formStack}>
      <div className="grid grid-cols-2 gap-base">
        <Detail label="Provider" value={config?.title ?? values.provider} />
        <Detail label="Storage Location" value={values.bucket || values.container || "Not specified"} />
        {values.prefix && <Detail label="Prefix" value={values.prefix} />}
        {summary && (
          <>
            <Detail label="Files to import" value={summary.count} />
            <Detail label="Total size" value={summary.size} />
          </>
        )}
      </div>

      <Message variant="primary" title="Import Process">
        Files will be imported in the background. You can continue working while the import is in progress.
      </Message>
    </div>
  );
};
