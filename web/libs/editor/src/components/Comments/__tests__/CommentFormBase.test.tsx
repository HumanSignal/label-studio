import { describe, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { CommentFormBase } from "../CommentFormBase";

describe("CommentFormBase", () => {
  test("submits the trimmed comment from the button", () => {
    const onSubmit = mock();
    render(<CommentFormBase value="first" onSubmit={onSubmit} />);

    const input = screen.getByPlaceholderText("Add a comment") as HTMLTextAreaElement;
    expect(input.name).toBe("comment");
    expect(input.value).toBe("first");

    fireEvent.change(input, { target: { value: "  edited  " } });
    const button = screen.getByRole("button", { name: "Submit comment" }) as HTMLButtonElement;
    expect(button.type).toBe("submit");
    fireEvent.submit(input.form as HTMLFormElement);

    expect(onSubmit).toHaveBeenCalledWith("edited");
  });

  test("submits on Ctrl+Enter and reports each change", () => {
    const onSubmit = mock();
    const onChange = mock();
    render(<CommentFormBase onSubmit={onSubmit} onChange={onChange} />);

    const input = screen.getByPlaceholderText("Add a comment");
    fireEvent.change(input, { target: { value: "hello" } });
    expect(onChange).toHaveBeenCalledWith("hello");

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledWith("hello");
  });

  test("sends nothing for an empty comment without classifications", () => {
    const onSubmit = mock();
    render(<CommentFormBase onSubmit={onSubmit} />);

    fireEvent.submit(screen.getByPlaceholderText<HTMLTextAreaElement>("Add a comment").form as HTMLFormElement);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
