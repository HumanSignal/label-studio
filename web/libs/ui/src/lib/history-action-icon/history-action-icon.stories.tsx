import type { Meta, StoryObj } from "@storybook/react";
import { Typography } from "../typography/typography";
import { HISTORY_ACTIONS, HistoryActionIcon } from "./history-action-icon";

const meta = {
  title: "Data display/HistoryActionIcon",
  component: HistoryActionIcon,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The outline icon that marks an annotation history row. The classic editor and the Interface editor both draw it, so their History panels match. Decorative: always render the action label next to it.",
      },
    },
  },
  args: { action: "accepted" },
  argTypes: { action: { control: "select", options: [...HISTORY_ACTIONS] } },
} satisfies Meta<typeof HistoryActionIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** Every history action, as the History panels show them. */
export const AllActions: Story = {
  render: () => (
    <div className="flex flex-col gap-tight p-wide">
      {HISTORY_ACTIONS.map((action) => (
        <div key={action} className="flex items-center gap-tight">
          <HistoryActionIcon action={action} />
          <Typography variant="body" size="small">
            {action}
          </Typography>
        </div>
      ))}
    </div>
  ),
};
