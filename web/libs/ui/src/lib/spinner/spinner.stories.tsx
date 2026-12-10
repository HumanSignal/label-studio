import type { Meta, StoryObj } from "@storybook/react";
import { SPINNER_SIZES, Spinner } from "./spinner";

const meta: Meta<typeof Spinner> = {
  component: Spinner,
  title: "Feedback/Spinner",
  argTypes: {
    size: { control: "select", options: Object.keys(SPINNER_SIZES), table: { defaultValue: { summary: "medium" } } },
    fill: { control: "boolean" },
    label: { control: "text", table: { defaultValue: { summary: "Loading" } } },
  },
};

export default meta;
type Story = StoryObj<typeof Spinner>;

export const Default: Story = {
  args: {},
};

/** A line: a status beside text, a value inside a control, a table cell, the row that loads more items. */
export const Line: Story = {
  render: () => (
    <div className="flex flex-col gap-base">
      <Spinner size="small" label="Preparing file…" showLabel />
      <div className="flex items-center justify-between w-[220px] h-8 px-tight rounded-small border border-neutral-border">
        <span>ana</span>
        <Spinner size="small" />
      </div>
    </div>
  ),
};

/** A section: a card, a tab's content, a panel, a dialog body. fill centres it in the parent. */
export const Section: Story = {
  render: () => (
    <div className="w-[360px] h-[200px] rounded-large border border-neutral-border bg-neutral-surface">
      <Spinner fill />
    </div>
  ),
};

/** The page: the route's whole content area. */
export const Page: Story = {
  render: () => (
    <div className="w-[720px] h-[400px] border border-dashed border-neutral-border">
      <Spinner size="large" fill />
    </div>
  ),
};
