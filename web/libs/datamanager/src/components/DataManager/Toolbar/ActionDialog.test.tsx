import { afterEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ActionDialog, type ActionDialogProps } from "./ActionDialog";

const store = (result: unknown = { ok: true }, fetched: unknown = null) => ({
  fetchActionForm: mock(async () => fetched),
  invokeAction: mock(async () => result),
  SDK: { invoke: mock() },
});

const open = (props: Partial<ActionDialogProps> & { store: ReturnType<typeof store> }) => {
  const onClose = mock();
  render(
    <ActionDialog
      action={{ id: "action" }}
      title="Confirm action"
      okText="OK"
      onClose={onClose}
      {...(props as Omit<ActionDialogProps, "onClose">)}
    />,
  );
  return onClose;
};

const ok = () => fireEvent.click(screen.getByTestId("dialog-ok-button"));

afterEach(() => cleanup());

// The expected bodies were recorded from the old Data Manager form builder (Form.Builder + assembleFormData)
// with the same fields, before the dialog moved to the form kit.
describe("Data Manager action dialog", () => {
  it("sends the described fields with their starting values", async () => {
    const actions = store();
    const onClose = open({
      store: actions,
      action: { id: "create_project_from_tasks" },
      form: [
        {
          columnCount: 1,
          fields: [
            { type: "input", name: "title", label: "New project name", required: true, value: "Demo (copy)" },
            {
              type: "select",
              name: "copy_mode",
              label: "Copy",
              options: [
                { value: "tasks", label: "Tasks" },
                { value: "all", label: "All" },
              ],
              value: "tasks",
            },
          ],
        },
      ],
    });

    expect(screen.getByLabelText(/^New project name/)).toHaveValue("Demo (copy)");
    ok();

    await waitFor(() =>
      expect(actions.invokeAction).toHaveBeenCalledWith("create_project_from_tasks", {
        body: { title: "Demo (copy)", copy_mode: "tasks" },
      }),
    );
    expect(actions.SDK.invoke).toHaveBeenCalledWith("actionDialogOk", "create_project_from_tasks", {
      body: { title: "Demo (copy)", copy_mode: "tasks" },
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("sends a number field as a number", async () => {
    const actions = store();
    open({
      store: actions,
      form: [{ columnCount: 1, fields: [{ type: "number", name: "source_annotation_id", label: "Source ID" }] }],
    });

    fireEvent.change(screen.getByLabelText("Source ID"), { target: { value: "42" } });
    fireEvent.blur(screen.getByLabelText("Source ID"));
    ok();

    await waitFor(() =>
      expect(actions.invokeAction).toHaveBeenCalledWith("action", { body: { source_annotation_id: 42 } }),
    );
  });

  it("keeps the dialog open on a missing required field, without running the action", async () => {
    const actions = store();
    const onClose = open({
      store: actions,
      form: [{ columnCount: 1, fields: [{ type: "input", name: "title", label: "New project name", required: true }] }],
    });

    ok();

    expect(await screen.findByText("New project name is required")).toBeInTheDocument();
    expect(actions.invokeAction).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows what the action refused on its field and keeps the dialog open", async () => {
    const actions = store({
      error: true,
      errorMessages: [{ label: "column-error-0", messages: ["Enter a valid number value."] }],
      validationErrors: { value: ["Enter a valid number value."] },
    });
    const onClose = open({
      store: actions,
      action: { id: "add_data_field" },
      form: [{ columnCount: 1, fields: [{ type: "input", name: "value", label: "Value" }] }],
    });

    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "abc" } });
    ok();

    expect(await screen.findByText("Enter a valid number value.")).toBeInTheDocument();
    expect(screen.getByLabelText("Value")).toHaveAttribute("aria-invalid", "true");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a refusal without a field in the dialog's message", async () => {
    const actions = store({
      error: true,
      errorMessages: [{ label: "column-error-0", messages: ["There was an error adding or updating the column."] }],
    });
    open({ store: actions, form: [{ columnCount: 1, fields: [{ type: "input", name: "value", label: "Value" }] }] });

    ok();

    expect(await screen.findByText("There was an error adding or updating the column.")).toBeInTheDocument();
  });

  it("confirms an action without fields: fetches its form, then runs it with no body", async () => {
    const actions = store();
    const onClose = open({ store: actions, text: "You are about to delete the selected tasks.", destructive: true });

    expect(screen.getByText("You are about to delete the selected tasks.")).toBeInTheDocument();
    await waitFor(() => expect(actions.fetchActionForm).toHaveBeenCalledWith("action"));
    ok();

    await waitFor(() => expect(actions.invokeAction).toHaveBeenCalledWith("action", { body: undefined }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("uses the fields the API describes when the action list did not carry them", async () => {
    const actions = store({ ok: true }, [
      { columnCount: 1, fields: [{ type: "input", name: "new_label_name", label: "New label name", value: "cat" }] },
    ]);
    open({ store: actions });

    await waitFor(() => expect(screen.getByLabelText("New label name")).toHaveValue("cat"));
    ok();

    await waitFor(() =>
      expect(actions.invokeAction).toHaveBeenCalledWith("action", { body: { new_label_name: "cat" } }),
    );
  });

  const paymentForm = (selectionMode: string, userIds?: string[]) => [
    {
      columnCount: 1,
      fields: [
        {
          type: "select",
          name: "work_type",
          label: "Approve payment for",
          options: [{ value: "both", label: "Annotations and Reviews" }],
          required: true,
          value: "both",
        },
        {
          type: "select",
          name: "selection_mode",
          label: "User selection",
          options: [
            { value: "all", label: "All users" },
            { value: "include", label: "Only specific users" },
          ],
          required: true,
          value: selectionMode,
        },
        {
          type: "multiselect",
          name: "user_ids",
          label: "Users",
          options: [
            { value: "7", label: "ann@example.com" },
            { value: "9", label: "rev@example.com" },
          ],
          searchable: true,
          allowEmpty: true,
          ...(userIds ? { value: userIds } : {}),
          visible_when: { field: "selection_mode", values: ["include", "exclude"] },
        },
      ],
    },
  ];

  it("hides a field until the field it depends on allows it, and leaves it out of the request", async () => {
    const actions = store();
    open({ store: actions, action: { id: "approve_for_payment" }, form: paymentForm("all") });

    expect(screen.queryByText("Users")).toBeNull();
    ok();

    await waitFor(() =>
      expect(actions.invokeAction).toHaveBeenCalledWith("approve_for_payment", {
        body: { work_type: "both", selection_mode: "all" },
      }),
    );
  });

  it("renders a multiselect as a multiple Select and sends the chosen ids as a list", async () => {
    const actions = store();
    open({ store: actions, action: { id: "approve_for_payment" }, form: paymentForm("include", ["7", "9"]) });

    expect(screen.getByText("Users")).toBeInTheDocument();
    expect(document.querySelector('input[type="multiselect"]')).toBeNull();
    expect(document.querySelector('[data-testid^="select-trigger-user_ids"]')).not.toBeNull();
    ok();

    await waitFor(() =>
      expect(actions.invokeAction).toHaveBeenCalledWith("approve_for_payment", {
        body: { work_type: "both", selection_mode: "include", user_ids: ["7", "9"] },
      }),
    );
  });

  it("shows Reject action only with a Reject decision", async () => {
    const reviewForm = (verdict?: string) => [
      {
        columnCount: 1,
        fields: [
          {
            type: "select",
            name: "verdict",
            label: "Decision",
            options: [
              { value: "accept", label: "Accept" },
              { value: "reject", label: "Reject" },
            ],
            ...(verdict ? { value: verdict } : {}),
          },
          {
            type: "select",
            name: "reject_action",
            label: "Reject action",
            options: [{ value: "remove", label: "Reject and do not require rework" }],
            value: "remove",
            visible_when: { field: "verdict", values: ["reject"] },
          },
        ],
      },
    ];

    const accept = store();
    open({ store: accept, action: { id: "bulk_review" }, form: reviewForm("accept") });
    expect(screen.queryByText("Reject action")).toBeNull();
    ok();
    await waitFor(() =>
      expect(accept.invokeAction).toHaveBeenCalledWith("bulk_review", { body: { verdict: "accept" } }),
    );
    cleanup();

    const reject = store();
    open({ store: reject, action: { id: "bulk_review" }, form: reviewForm("reject") });
    expect(screen.getByText("Reject action")).toBeInTheDocument();
    ok();
    await waitFor(() =>
      expect(reject.invokeAction).toHaveBeenCalledWith("bulk_review", {
        body: { verdict: "reject", reject_action: "remove" },
      }),
    );
  });
});
