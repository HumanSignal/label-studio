import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TabNameForm } from "./TabNameForm";

const setup = () => {
  const onSave = mock();
  const onCancel = mock();
  render(<TabNameForm title="Default" onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel, input: screen.getByLabelText("Tab name") as HTMLInputElement };
};

describe("TabNameForm", () => {
  it("saves the new name once on Enter", async () => {
    const { onSave, input } = setup();
    fireEvent.change(input, { target: { value: "Review queue" } });
    fireEvent.submit(input.form as HTMLFormElement);
    fireEvent.blur(input);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("Review queue"));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("saves when the field loses focus", async () => {
    const { onSave, input } = setup();
    fireEvent.change(input, { target: { value: "Batch 2" } });
    fireEvent.blur(input);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("Batch 2"));
  });

  it("keeps the old name on Escape", () => {
    const first = setup();
    fireEvent.keyDown(first.input, { key: "Escape" });
    expect(first.onCancel).toHaveBeenCalledTimes(1);
    expect(first.onSave).not.toHaveBeenCalled();
  });

  it("does not save an empty name", () => {
    const { onSave, onCancel, input } = setup();
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.blur(input);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});
