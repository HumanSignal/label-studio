import { formatDistanceToNow } from "date-fns";
import { FileIcon, MagnifyingGlassIcon } from "@humansignal/icons";
import { Button, EmptyState, Select, Tooltip, Typography } from "@humansignal/ui";
import { FormControl, FormInput, FormSection, FormToggle, useFormValue, formStack } from "../../../forms";
import type { StorageFile, StorageForm } from "../values";

interface PreviewStepProps {
  form: StorageForm;
  /** The provider's name: Redis names its location a path, local files have their own path field. */
  type: string;
  filesPreview: StorageFile[] | null;
  formatSize: (bytes: number) => string;
}

const regexFilters = [
  { title: "Images", regex: ".*.(jpe?g|png|gif)$", blob: true },
  { title: "Videos", regex: ".*\\.(mp4|avi|mov|wmv|webm)$", blob: true },
  { title: "Audio", regex: ".*\\.(mp3|wav|ogg|flac)$", blob: true },
  { title: "Tabular", regex: ".*\\.(csv|tsv)$", blob: true },
  { title: "JSON", regex: ".*\\.json$", blob: false },
  { title: "JSONL", regex: ".*\\.jsonl$", blob: false },
  { title: "Parquet", regex: ".*\\.parquet$", blob: false },
  { title: "All Tasks Files", regex: ".*\\.(json|jsonl|parquet)$", blob: false },
] as const;

const importMethods = [
  { value: "Files", label: "Files - Automatically creates a task for each storage object (e.g. JPG, MP3, TXT)" },
  { value: "Tasks", label: "Tasks - Treat each JSON, JSONL, or Parquet as one or more task definitions per file" },
];

const shortKey = (key: string) => (key.length > 28 ? `${key.slice(0, 12)}...${key.slice(-13)}` : key);

const FilesPreview = ({
  files,
  formatSize,
}: Pick<PreviewStepProps, "formatSize"> & { files: StorageFile[] | null }) => {
  if (files === null) {
    return (
      <EmptyState
        className="h-full p-base"
        size="small"
        variant="neutral"
        icon={<FileIcon />}
        title="No Preview Available"
        description='Configure your import settings and click "Load Preview" to see a sample of files that will be imported.'
      />
    );
  }
  if (files.length === 0) {
    return (
      <EmptyState
        className="h-full p-base"
        size="small"
        variant="neutral"
        icon={<MagnifyingGlassIcon />}
        title="No Files Found"
        description="No files matching your current criteria were found. Try adjusting your filter settings and reload the preview."
      />
    );
  }
  return (
    <div className="flex h-full flex-col gap-tighter overflow-auto p-tight" data-testid="storage-files-preview">
      {files.map((file, index) => (
        <div
          key={file.key ?? `more-${index}`}
          className="flex justify-between gap-base rounded-small bg-neutral-surface px-tight py-tightest"
        >
          {file.key === null ? (
            <Typography variant="body" size="smaller" fontStyle="italic">
              ... preview limit reached ...
            </Typography>
          ) : (
            <Tooltip title={file.key}>
              <Typography variant="body" size="smaller" className="min-w-0 truncate">
                {shortKey(file.key)}
              </Typography>
            </Tooltip>
          )}
          <Typography variant="body" size="smaller" className="shrink-0 whitespace-nowrap text-neutral-content-subtler">
            {[
              file.last_modified && formatDistanceToNow(new Date(file.last_modified), { addSuffix: true }),
              file.size && formatSize(file.size),
            ]
              .filter(Boolean)
              .join(" • ")}
          </Typography>
        </div>
      ))}
    </div>
  );
};

export const PreviewStep = ({ form, type, filesPreview, formatSize }: PreviewStepProps) => {
  const importsFiles = Boolean(useFormValue(form, "use_blob_urls"));
  const isRedis = type === "redis";

  return (
    <div className={formStack}>
      <div className="grid grid-cols-1 gap-wide md:grid-cols-2">
        <FormSection nested title="Import Configuration">
          {/* Local files has its own path field in the connection step. */}
          {type !== "localfiles" && (
            <FormInput
              form={form}
              name={isRedis ? "path" : "prefix"}
              label={isRedis ? "Path to Files" : "Bucket Prefix"}
              description={
                isRedis
                  ? "Specify the folder path within your storage where your files are located"
                  : "Specify the folder path within your bucket where your files are located"
              }
              placeholder="path/to/files/ or leave empty for root"
            />
          )}

          <FormControl
            form={form}
            name="use_blob_urls"
            label="Import Method"
            description="Choose how to interpret your data from storage"
          >
            {(field) => (
              <Select
                name={field.name}
                triggerProps={{ id: field.id, "aria-describedby": field["aria-describedby"] }}
                value={field.value ? "Files" : "Tasks"}
                onChange={(method: string) => {
                  field.onChange(method === "Files");
                  // A filter written for one method does not fit the other.
                  form.setValue("regex_filter", "");
                }}
                onBlur={field.onBlur}
                options={importMethods}
                placeholder="Select import method"
                disabled={field.disabled}
                invalid={field.invalid}
              />
            )}
          </FormControl>

          <FormInput
            form={form}
            name="regex_filter"
            label="File Name Filter"
            description="Use regex patterns to filter which files are imported"
            placeholder={
              importsFiles
                ? ".*\\.(jpg|png)$ - imports only JPG, PNG files"
                : ".*\\.(json|jsonl|parquet)$ - imports task definitions"
            }
          />
          <div className="flex flex-wrap items-center gap-tighter">
            <Typography variant="body" size="smaller" className="text-neutral-content-subtler">
              Common filters:
            </Typography>
            {regexFilters
              .filter((filter) => filter.blob === importsFiles)
              .map((filter) => (
                <Button
                  key={filter.regex}
                  type="button"
                  look="ghost"
                  size="smaller"
                  onClick={() => form.setValue("regex_filter", filter.regex)}
                >
                  {filter.title}
                </Button>
              ))}
          </div>

          <FormToggle
            form={form}
            name="recursive_scan"
            label="Scan all sub-folders"
            description="Include files from all nested folders"
          />
        </FormSection>

        <FormSection nested title="Files Preview">
          <div className="h-[340px] overflow-hidden rounded-small border border-neutral-border">
            <FilesPreview files={filesPreview} formatSize={formatSize} />
          </div>
        </FormSection>
      </div>
    </div>
  );
};
