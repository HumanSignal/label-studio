import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { ApiContext } from "@humansignal/core";
import { recordRequests } from "@humansignal/app-common/forms/testing";

globalThis.location ??= window.location;

const { ProjectContext } = await import("../providers/ProjectProvider");
const { GeneralSettings } = await import("./Settings/GeneralSettings");
const { AnnotationSettings } = await import("./Settings/AnnotationSettings");
const { ModelTrainingSection } = await import("./Settings/MachineLearningSettings/ModelTrainingSection");
const { CustomBackendDialog } = await import("./Settings/MachineLearningSettings/Forms");
const WebhookDetail = (await import("./WebhookPage/WebhookDetail")).default;

const project = {
  id: 12,
  title: "Demo",
  description: "About",
  color: "#FF4C25",
  sampling: "Sequential sampling",
  show_instruction: false,
  expert_instruction: "Old",
  show_collab_predictions: false,
  model_version: "",
  start_training_on_annotation_update: false,
};

const webhooksInfo = {
  PROJECT_CREATED: { name: "Project created" },
  ANNOTATION_CREATED: { name: "Annotation created" },
};

afterEach(() => cleanup());

/** Renders a form on the kit, drives it, submits it, and returns the one request it sent. */
async function sent(ui: ReactNode, drive: (root: HTMLElement) => void) {
  const recorder = recordRequests({ id: 7 });
  try {
    render(
      <MemoryRouter>
        <ApiContext.Provider value={{ callApi: recorder.callApi } as never}>
          <ProjectContext.Provider value={{ project, fetchProject: () => {} } as never}>{ui}</ProjectContext.Provider>
        </ApiContext.Provider>
      </MemoryRouter>,
    );
    drive(document.body);
    fireEvent.submit(document.body.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(recorder.requests).toHaveLength(1));
    return recorder.requests[0];
  } finally {
    recorder.restore();
  }
}

const set = (root: HTMLElement, name: string, value: string) =>
  fireEvent.change(root.querySelector(`[name="${name}"]`) as HTMLElement, { target: { value } });

// Each expected body was recorded with recordRequests from the LSO form on the old engine, driven the same way,
// before it was removed. Differences are named where they appear.
describe("LSO forms on the kit send what the old engine forms sent", () => {
  it("General settings: a new name", async () => {
    const request = await sent(<GeneralSettings />, (root) => set(root, "title", "Renamed"));

    expect(request.target).toBe("updateProject");
    expect(request.params).toEqual({ pk: 12 });
    expect(request.body).toEqual({
      title: "Renamed",
      description: "About",
      color: "#FF4C25",
      sampling: "Sequential sampling",
    });
  });

  it("General settings: a colour and the sampling are the radio values", async () => {
    const request = await sent(<GeneralSettings />, () => {
      fireEvent.click(screen.getByRole("radio", { name: "Kiwi" }));
      fireEvent.click(screen.getByRole("radio", { name: /Random sampling/ }));
    });

    expect(request.body).toMatchObject({ color: "#9AC422", sampling: "Uniform sampling" });
  });

  it("Annotation settings: instructions shown before labeling", async () => {
    const request = await sent(<AnnotationSettings />, (root) => {
      set(root, "expert_instruction", "<b>New</b>");
      fireEvent.click(root.querySelector('[name="show_instruction"]') as HTMLElement);
    });

    expect(request.target).toBe("updateProject");
    expect(request.params).toEqual({ pk: 12 });
    expect(request.body).toEqual({
      show_instruction: true,
      expert_instruction: "<b>New</b>",
      show_collab_predictions: false,
    });
  });

  it("Model settings: training on annotation submission", async () => {
    const request = await sent(<ModelTrainingSection project={project} onSaved={() => {}} />, (root) =>
      fireEvent.click(root.querySelector('[name="start_training_on_annotation_update"]') as HTMLElement),
    );

    expect(request.target).toBe("updateProject");
    expect(request.params).toEqual({ pk: 12 });
    expect(request.body).toEqual({ start_training_on_annotation_update: true });
  });

  // The old form read the project id from a hidden input, so it sent it as the string "12".
  it("ML backend: a new backend", async () => {
    const request = await sent(
      <CustomBackendDialog
        open
        action="addMLBackend"
        backend={null}
        project={{ id: 12 }}
        onSubmit={() => {}}
        onClose={() => {}}
      />,
      (root) => {
        set(root, "title", "Model");
        set(root, "url", "http://ml:9090");
      },
    );

    expect(request.target).toBe("addMLBackend");
    expect(request.body).toEqual({
      project: 12,
      title: "Model",
      url: "http://ml:9090",
      auth_method: "NONE",
      extra_params: "",
      is_interactive: false,
    });
  });

  it("ML backend: an edit", async () => {
    const request = await sent(
      <CustomBackendDialog
        open
        action="updateMLBackend"
        backend={{
          id: 7,
          title: "Sentiment",
          url: "http://ml",
          auth_method: "NONE",
          extra_params: "",
          is_interactive: false,
        }}
        project={{ id: 12 }}
        onSubmit={() => {}}
        onClose={() => {}}
      />,
      (root) => set(root, "title", "Sentiment v2"),
    );

    expect(request.target).toBe("updateMLBackend");
    expect(request.params).toEqual({ pk: 7 });
    expect(request.body).toEqual({
      project: 12,
      title: "Sentiment v2",
      url: "http://ml",
      auth_method: "NONE",
      extra_params: "",
      is_interactive: false,
    });
  });

  // Stored through the API or the SDK, extra params can be a JSON object: it is edited as JSON and sent back as one.
  it("ML backend: an edit keeps object extra params", async () => {
    const request = await sent(
      <CustomBackendDialog
        open
        action="updateMLBackend"
        backend={{
          id: 7,
          title: "Sentiment",
          url: "http://ml",
          auth_method: "NONE",
          extra_params: { batch_size: 16 },
          is_interactive: false,
        }}
        project={{ id: 12 }}
        onSubmit={() => {}}
        onClose={() => {}}
      />,
      (root) => {
        expect((root.querySelector('[name="extra_params"]') as HTMLTextAreaElement).value).toBe(
          JSON.stringify({ batch_size: 16 }, null, 2),
        );
        set(root, "title", "Sentiment v2");
      },
    );

    expect(request.body).toMatchObject({ title: "Sentiment v2", extra_params: { batch_size: 16 } });
  });

  it("Webhook: a new webhook", async () => {
    const request = await sent(
      <WebhookDetail
        webhook={null}
        webhooksInfo={webhooksInfo}
        fetchWebhooks={async () => {}}
        onBack={() => {}}
        onSelectActive={() => {}}
      />,
      (root) => set(root, "url", "https://hook.example.com"),
    );

    expect(request.target).toBe("createWebhook");
    expect(request.body).toEqual({
      url: "https://hook.example.com",
      project: 12,
      send_for_all_actions: true,
      headers: {},
      actions: [],
      is_active: true,
      send_payload: true,
    });
  });

  it("Webhook: an edit keeps its header and actions", async () => {
    const request = await sent(
      <WebhookDetail
        webhook={{
          id: 3,
          url: "https://a.example.com",
          is_active: true,
          send_payload: true,
          send_for_all_actions: false,
          headers: { Authorization: "Token x" },
          actions: ["PROJECT_CREATED"],
        }}
        webhooksInfo={webhooksInfo}
        fetchWebhooks={async () => {}}
        onBack={() => {}}
        onSelectActive={() => {}}
      />,
      (root) => set(root, "url", "https://b.example.com"),
    );

    expect(request.target).toBe("updateWebhook");
    expect(request.params).toEqual({ pk: 3 });
    expect(request.body).toEqual({
      url: "https://b.example.com",
      project: 12,
      send_for_all_actions: false,
      headers: { Authorization: "Token x" },
      actions: ["PROJECT_CREATED"],
      is_active: true,
      send_payload: true,
    });
  });
});
