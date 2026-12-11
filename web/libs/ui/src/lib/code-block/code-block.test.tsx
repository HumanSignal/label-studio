import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { CodeBlock } from "./code-block";

describe("CodeBlock", () => {
  it("copies without submitting the form it sits in", () => {
    const onSubmit = mock((event: Event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit as never}>
        <CodeBlock code='{"Version": "2012-10-17"}' allowCopy />
      </form>,
    );

    const copy = screen.getByRole("button", { name: "Copy" });
    expect(copy.getAttribute("type")).toBe("button");
    fireEvent.click(copy);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
