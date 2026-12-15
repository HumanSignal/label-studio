import { fireEvent, render, screen } from "@testing-library/react";
import { FormFooter } from "./form-footer";

const renderFooter = (props: Partial<Parameters<typeof FormFooter>[0]> = {}) => {
  const onIntent = mock();
  render(
    <FormFooter
      step="connection"
      isFirstStep={false}
      isLastStep={false}
      isEditMode={false}
      target="import"
      connectionChecked={false}
      previewLoaded={false}
      running={null}
      onPrevious={mock()}
      onIntent={onIntent}
      {...props}
    />,
  );
  return onIntent;
};

describe("FormFooter connection test button", () => {
  it("turns into the standard positive button once the connection is verified", () => {
    renderFooter({ connectionChecked: true });

    const button = screen.getByRole("button", { name: "Connection Verified" });
    expect(button).toHaveAttribute("data-variant", "positive");
    expect(button.className).not.toContain("bg-positive-surface-content-subtle");
    expect(button.className).not.toContain("text-positive-content");
  });

  it("is a primary button before the connection is tested", () => {
    renderFooter();

    expect(screen.getByRole("button", { name: "Test Connection" })).toHaveAttribute("data-variant", "primary");
  });

  it("is secondary to going forward: outlined, beside a neutral Previous", () => {
    renderFooter();

    expect(screen.getByRole("button", { name: "Test Connection" })).toHaveAttribute("data-look", "outlined");
    expect(screen.getByRole("button", { name: "Previous" })).toHaveAttribute("data-variant", "neutral");
    expect(screen.getByRole("button", { name: "Next" })).not.toHaveAttribute("data-look", "outlined");
  });
});

describe("FormFooter forward button", () => {
  it("waits for a tested connection on a new storage, not on a stored one", () => {
    renderFooter();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("lets a stored storage go on without testing again", () => {
    renderFooter({ isEditMode: true });
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("offers Save & Sync and Save on the last step of an import storage", () => {
    const onIntent = renderFooter({ step: "review", isLastStep: true });

    fireEvent.click(screen.getByRole("button", { name: "Save & Sync" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onIntent.mock.calls.map(([intent]) => intent)).toEqual(["saveSync", "save"]);
  });

  it("offers only Save on the last step of an export storage", () => {
    const onIntent = renderFooter({ target: "export", isLastStep: true, connectionChecked: true });

    expect(screen.queryByRole("button", { name: "Save & Sync" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onIntent.mock.calls).toEqual([["save"]]);
  });

  it("marks the preview as loaded", () => {
    renderFooter({ step: "preview", previewLoaded: true });
    expect(screen.getByRole("button", { name: "✓ Preview Loaded" })).toBeDisabled();
  });
});
