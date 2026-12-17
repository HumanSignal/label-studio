import { useEffect, useState } from "react";
import { useHistory } from "react-router";
import { z } from "zod";
import { Badge, Button, CodeBlock, Message, ModalWindow, Radio, Typography } from "@humansignal/ui";
import {
  LsExportIcon,
  ArrowSquareOutIcon,
  BookOpenIcon,
  CodeIcon,
  TerminalIcon,
  WarningCircleIcon,
} from "@humansignal/icons";
import { Form, FormMessage, FormRadioGroup, useAppForm, useFormValue } from "@humansignal/app-common/forms";
import { useAPI } from "../../providers/ApiProvider";
import { useFixedLocation, useParams } from "../../providers/RoutesProvider";
import { isDefined } from "../../utils/helpers";

// Community Edition exports run synchronously in a single HTTP request.
// Large exports can exceed typical proxy timeouts, so we warn early and link to alternatives.
const LARGE_EXPORT_TASK_THRESHOLD = 1000;
const EXPORT_TIMEOUT_DOCS_URL = "https://labelstud.io/guide/export.html#Export-timeout-in-Community-Edition";
const EXPORT_CONSOLE_DOCS_URL = "https://labelstud.io/guide/export.html#Export-using-console-command";
const EXPORT_SNAPSHOT_SDK_URL = "https://api.labelstud.io/api-reference/api-reference/projects/exports/create";
const ENTERPRISE_URL = "https://docs.humansignal.com/guide/label_studio_compare";
const EXPORT_FORM_ID = "export-form";

type ExportFormat = { name: string; title: string; description?: string; disabled?: boolean; tags?: string[] };

const schema = z.object({ exportType: z.string() });

const downloadFile = (blob: Blob, filename: string | null) => {
  const link = document.createElement("a");

  link.href = URL.createObjectURL(blob);
  link.download = filename ?? "";
  link.click();
};

const isTimeoutLikeStatus = (status: number) => status === 408 || status === 502 || status === 504;

/** A format's tag as a badge: Enterprise, Beta and New each get their own colour. */
const tagVariant = (tag: string) => {
  const tagLower = tag?.toLowerCase() || "";
  if (tagLower.includes("enterprise")) return "gradient";
  if (tagLower === "beta") return "plum";
  if (tagLower.includes("new")) return "positive";
  return "primary";
};

const ExternalLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-tightest">
    {children}
    <ArrowSquareOutIcon size={14} weight="bold" />
  </a>
);

export const ExportPage = () => {
  const history = useHistory();
  const location = useFixedLocation();
  const pageParams = useParams();
  const api = useAPI();

  const [downloadingMessage, setDownloadingMessage] = useState(false);
  const [availableFormats, setAvailableFormats] = useState<ExportFormat[]>([]);
  const [projectTaskNumber, setProjectTaskNumber] = useState<number | null>(null);
  const [exportIssue, setExportIssue] = useState<"timeout" | null>(null);

  const form = useAppForm({
    schema,
    defaultValues: { exportType: "JSON" },
    // The export is a download: the file comes back as the response, so the request is made here.
    onSubmit: async ({ exportType }) => {
      setExportIssue(null);
      const messageTimer = window.setTimeout(() => setDownloadingMessage(true), 1000);

      try {
        const response = await api.callApi<any>("exportRaw", {
          params: { pk: pageParams.id, exportType },
        });

        // The API proxy can return `null` for certain network errors; treat it as timeout-like
        // and show actionable guidance instead of a generic error.
        if (!response) {
          setExportIssue("timeout");
          return null;
        }

        if (response.ok) {
          const blob = await response.blob();

          downloadFile(blob, response.headers.get("filename"));
          return { $meta: { ok: true, status: response.status } };
        }

        if (isTimeoutLikeStatus(response.status)) {
          setExportIssue("timeout");
          return null;
        }

        api.handleError(response);
        return null;
      } finally {
        window.clearTimeout(messageTimer);
        setDownloadingMessage(false);
      }
    },
  });
  const exportType = useFormValue(form, "exportType");
  const downloading = form.isSubmitting;

  useEffect(() => {
    if (isDefined(pageParams.id)) {
      let cancelled = false;

      api
        .callApi<ExportFormat[]>("exportFormats", {
          params: {
            pk: pageParams.id,
          },
        })
        .then((formats) => {
          if (cancelled || !formats) return;
          setAvailableFormats(formats);
          if (formats[0]?.name) form.setValue("exportType", formats[0].name);
        });

      // Fetch project metadata to show a proactive warning for large exports.
      // This is best-effort and should not trigger global error UI if it fails.
      api
        .callApi<{ task_number?: number }>("project", {
          params: { pk: pageParams.id },
          errorFilter: () => true,
        })
        .then((project) => {
          if (cancelled) return;
          setProjectTaskNumber(project?.task_number ?? null);
        });

      return () => {
        cancelled = true;
      };
    }
  }, [pageParams.id]);

  return (
    <ModalWindow
      open
      onOpenChange={(open) => {
        if (open || downloading) return;
        const path = location.pathname.replace(ExportPage.path, "");
        const search = location.search;

        history.replace(`${path}${search !== "?" ? search : ""}`);
      }}
      title="Export data"
      size="medium"
      showCloseButton={!downloading}
      closeOnScrimClick={false}
      dataTestId="export-modal"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-base">
          <Typography variant="body" size="small" className="min-w-[240px] flex-1">
            <a href={EXPORT_TIMEOUT_DOCS_URL} target="_blank" rel="noreferrer">
              Having a timeout or trouble exporting large projects?
            </a>
          </Typography>
          <Button
            type="submit"
            form={EXPORT_FORM_ID}
            className="w-[135px]"
            waiting={downloading}
            leading={<LsExportIcon />}
            aria-label="Export data"
          >
            Export
          </Button>
        </div>
      }
    >
      <Form form={form} id={EXPORT_FORM_ID}>
        <FormRadioGroup
          form={form}
          name="exportType"
          label="You can export dataset in one of the following formats:"
          variant="card"
        >
          {availableFormats.map((format) => (
            <Radio
              key={format.name}
              value={format.name}
              disabled={format.disabled}
              label={format.title}
              // The badges get their own row under the title and wrap there; the description follows.
              description={
                format.tags?.length ? (
                  <span className="flex flex-col gap-tight">
                    <span className="flex flex-wrap items-center gap-tighter">
                      {format.tags.map((tag) => (
                        <Badge key={tag} variant={tagVariant(tag)} size="small">
                          {tag}
                        </Badge>
                      ))}
                    </span>
                    {format.description && <span>{format.description}</span>}
                  </span>
                ) : (
                  format.description
                )
              }
            />
          ))}
        </FormRadioGroup>
        <Typography variant="body" size="small" className="text-neutral-content-subtler">
          Can't find an export format?
          <br />
          Please let us know in{" "}
          <a href="https://slack.labelstud.io/?source=product-export" target="_blank" rel="noreferrer">
            Slack
          </a>{" "}
          or submit an issue to the{" "}
          <a href="https://github.com/HumanSignal/label-studio-converter/issues" target="_blank" rel="noreferrer">
            Repository
          </a>
        </Typography>
        <ExportLargeProjectWarning taskCount={projectTaskNumber} />
        {exportIssue === "timeout" && <ExportTimeoutGuidance projectId={pageParams.id} exportType={exportType} />}
        {downloadingMessage && (
          <Typography variant="body" size="small" className="text-center text-neutral-content-subtle">
            Files are being prepared. It might take long time.
          </Typography>
        )}
        <FormMessage />
      </Form>
    </ModalWindow>
  );
};

ExportPage.path = "/export";
ExportPage.modal = true;

const ExportLargeProjectWarning = ({ taskCount }: { taskCount: number | null }) => {
  if (!Number.isFinite(taskCount) || (taskCount ?? 0) < LARGE_EXPORT_TASK_THRESHOLD) return null;

  return (
    <Message variant="primary" size="small" title={`Large project detected (${taskCount?.toLocaleString()} tasks)`}>
      To avoid potential timeouts during large dataset exports in the Community Edition, use the{" "}
      <a href={EXPORT_TIMEOUT_DOCS_URL} target="_blank" rel="noreferrer">
        CLI/SDK export options
      </a>{" "}
      or consider{" "}
      <a href={ENTERPRISE_URL} target="_blank" rel="noreferrer">
        Enterprise
      </a>{" "}
      for background exports at scale.
    </Message>
  );
};

const GuidanceItem = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex items-start gap-tight">
    <span className="mt-tightest flex shrink-0 text-neutral-icon">{icon}</span>
    <div className="flex min-w-0 flex-1 flex-col gap-tight">{children}</div>
  </div>
);

const ExportTimeoutGuidance = ({ projectId, exportType }: { projectId: string | number; exportType: string }) => {
  const cliCommand = `label-studio export ${projectId} ${exportType} --export-path=<output-path>`;

  return (
    <Message variant="warning" size="small" title="Export timed out">
      <div className="flex flex-col gap-base">
        <Typography variant="body" size="small">
          This export is processed synchronously in the Community Edition UI and can exceed typical reverse-proxy
          timeouts (often around 90 seconds) for large datasets.
        </Typography>
        <Typography variant="label" size="small">
          Recommended options:
        </Typography>
        <GuidanceItem icon={<TerminalIcon size={16} weight="bold" />}>
          <Typography variant="body" size="small">
            Export using the <ExternalLink href={EXPORT_CONSOLE_DOCS_URL}>console command</ExternalLink>:
          </Typography>
          <CodeBlock code={cliCommand} allowCopy />
        </GuidanceItem>
        <GuidanceItem icon={<CodeIcon size={16} weight="bold" />}>
          <Typography variant="body" size="small">
            Use <ExternalLink href={EXPORT_SNAPSHOT_SDK_URL}>export snapshots via the SDK</ExternalLink> to create and
            download a snapshot without relying on a single UI request.
          </Typography>
        </GuidanceItem>
        <GuidanceItem icon={<WarningCircleIcon size={16} weight="bold" />}>
          <Typography variant="body" size="small">
            For large-scale exports in the UI, consider{" "}
            <ExternalLink href={ENTERPRISE_URL}>Label Studio Enterprise</ExternalLink> since it is designed for
            large-scale projects and asynchronous exports.
          </Typography>
        </GuidanceItem>
        <GuidanceItem icon={<BookOpenIcon size={16} weight="bold" />}>
          <Typography variant="body" size="small">
            More details in the documentation:{" "}
            <ExternalLink href={EXPORT_TIMEOUT_DOCS_URL}>Export timeout in Community Edition</ExternalLink>
          </Typography>
        </GuidanceItem>
      </div>
    </Message>
  );
};
