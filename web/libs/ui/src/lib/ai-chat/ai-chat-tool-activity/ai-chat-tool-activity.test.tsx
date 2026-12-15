import { render, screen, fireEvent } from "@testing-library/react";
import { AiChatToolActivity } from "./ai-chat-tool-activity";

const items = [
  { id: "1", label: "Read flavors.ts", detail: "flavors.ts", status: "completed" as const },
  { id: "2", label: "Edit schedule", detail: "schedule.tsx", status: "running" as const },
  { id: "3", label: "Draft email", status: "failed" as const },
];

describe("AiChatToolActivity", () => {
  it("renders summary and collapses items by default", () => {
    render(<AiChatToolActivity summary="2 tool calls, 1 message" items={items} />);
    expect(screen.getByRole("button", { name: /2 tool calls, 1 message/i })).toBeInTheDocument();
    expect(screen.queryByText("Read flavors.ts")).not.toBeInTheDocument();
  });

  it("expands to show activity items", () => {
    render(<AiChatToolActivity summary="2 tool calls" items={items} defaultExpanded />);
    expect(screen.getByText("Read flavors.ts")).toBeInTheDocument();
    expect(screen.getByText("Edit schedule")).toBeInTheDocument();
    expect(screen.getByText("Draft email")).toBeInTheDocument();
  });

  it("toggles expansion from the summary button", () => {
    render(<AiChatToolActivity summary="Tools" items={items} defaultExpanded={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Tools/i }));
    expect(screen.getByText("Read flavors.ts")).toBeInTheDocument();
  });

  it("exposes status on each item for styling and a11y", () => {
    render(<AiChatToolActivity summary="Tools" items={items} defaultExpanded />);
    expect(screen.getByTestId("ai-chat-tool-item-1")).toHaveAttribute("data-status", "completed");
    expect(screen.getByTestId("ai-chat-tool-item-2")).toHaveAttribute("data-status", "running");
    expect(screen.getByTestId("ai-chat-tool-item-3")).toHaveAttribute("data-status", "failed");
  });

  it("shows an attention status with the item's own label instead of Completed", () => {
    render(
      <AiChatToolActivity
        summary="Tools"
        items={[
          { id: "a", label: "visual_review", status: "attention", statusLabel: "Needs revision" },
          { id: "b", label: "visual_review", status: "attention" },
        ]}
        defaultExpanded
      />,
    );
    expect(screen.getByTestId("ai-chat-tool-item-a")).toHaveAttribute("data-status", "attention");
    expect(screen.getByText("Needs revision")).toBeInTheDocument();
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
  });

  it("lets a settled item rename its status badge", () => {
    render(
      <AiChatToolActivity
        summary="Tools"
        items={[{ id: "a", label: "check", status: "completed", statusLabel: "Passed" }]}
        defaultExpanded
      />,
    );
    expect(screen.getByText("Passed")).toBeInTheDocument();
    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
  });

  it("renders children slot instead of items when provided", () => {
    render(
      <AiChatToolActivity summary="Custom" defaultExpanded>
        <div>Custom activity body</div>
      </AiChatToolActivity>,
    );
    expect(screen.getByText("Custom activity body")).toBeInTheDocument();
  });

  it("shows a busy dots icon on the summary while tools are running", () => {
    render(<AiChatToolActivity summary="Generating…" items={items} />);
    const summary = screen.getByRole("button", { name: /Generating/i });
    expect(summary).toHaveAttribute("aria-busy", "true");
    expect(summary.querySelector("[data-testid='ai-chat-loading-icon']")).toBeInTheDocument();
  });

  it("shows the busy loader when `busy` is set even if no item is running", () => {
    const done = [{ id: "1", label: "Write code", status: "completed" as const }];
    const { rerender } = render(<AiChatToolActivity summary="Generating" items={done} busy />);
    const summary = screen.getByRole("button", { name: /Generating/i });
    expect(summary).toHaveAttribute("aria-busy", "true");
    expect(summary.querySelector("[data-testid='ai-chat-loading-icon']")).toBeInTheDocument();

    rerender(<AiChatToolActivity summary="Generating" items={done} />);
    expect(screen.getByRole("button", { name: /Generating/i })).not.toHaveAttribute("aria-busy");
  });

  it("can turn the loader off with busy={false} while an item is pending", () => {
    render(<AiChatToolActivity summary="Paused" items={items} busy={false} />);
    expect(screen.getByRole("button", { name: /Paused/i })).not.toHaveAttribute("aria-busy");
  });

  it("keeps a single throbber: header when collapsed, active step when expanded", () => {
    render(<AiChatToolActivity summary="Generating…" items={items} />);
    const summary = screen.getByRole("button", { name: /Generating/i });
    expect(summary.querySelectorAll("[data-testid='ai-chat-loading-icon']")).toHaveLength(1);

    fireEvent.click(summary);
    expect(summary.querySelector("[data-testid='ai-chat-loading-icon']")).not.toBeInTheDocument();
    expect(
      screen.getByTestId("ai-chat-tool-item-2").querySelector("[data-testid='ai-chat-loading-icon']"),
    ).toBeInTheDocument();
    expect(document.querySelectorAll("[data-testid='ai-chat-loading-icon']")).toHaveLength(1);
  });

  // FIT-3698 review: `busy` without a running row must keep the header loader when expanded.
  it("keeps the header loader when expanded while busy without a running item", () => {
    const done = [{ id: "1", label: "artifact_create", status: "completed" as const }];
    render(<AiChatToolActivity summary="Generating interface" items={done} busy />);
    fireEvent.click(screen.getByRole("button", { name: /Generating interface/i }));
    expect(screen.getByText("artifact_create")).toBeInTheDocument();
    expect(screen.getAllByTestId("ai-chat-loading-icon")).toHaveLength(1);
  });

  it("does not open an empty panel when there is nothing to list", () => {
    const { container } = render(<AiChatToolActivity summary="Generating interface" items={[]} busy />);
    const summary = screen.getByRole("button", { name: /Generating interface/i });
    fireEvent.click(summary);
    expect(container.querySelector("ul")).toBeNull();
    expect(summary).not.toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("ai-chat-loading-icon")).toHaveLength(1);
  });

  it("uses dots loading icon for in-progress rows instead of a custom icon", () => {
    render(
      <AiChatToolActivity
        summary="Tools"
        defaultExpanded
        items={[{ id: "run", label: "artifact_create", status: "running", icon: <span>custom</span> }]}
      />,
    );
    expect(screen.queryByText("custom")).not.toBeInTheDocument();
    expect(screen.getByTestId("ai-chat-tool-item-run")).toHaveAttribute("data-status", "running");
    expect(
      screen.getByTestId("ai-chat-tool-item-run").querySelector("[data-testid='ai-chat-loading-icon']"),
    ).toBeInTheDocument();
  });
});
