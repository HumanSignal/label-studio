import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "../button/button";
import { Typography } from "../typography/typography";
import { FloatingShelf, SplitWorkspace, WorkspacePane } from "./split-workspace";

const meta: Meta<typeof SplitWorkspace> = {
  component: SplitWorkspace,
  title: "Layout/SplitWorkspace",
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof SplitWorkspace>;

export const Default: Story = {
  render: () => (
    <div style={{ height: 420 }}>
      <SplitWorkspace direction="row">
        <WorkspacePane surface="inset">
          <FloatingShelf edge="top-left" collapsible label="Tools">
            <Button variant="neutral" look="ghost" size="smaller">
              Select
            </Button>
            <Button variant="neutral" look="ghost" size="smaller">
              Box
            </Button>
          </FloatingShelf>
          <div style={{ margin: "auto" }}>
            <Typography variant="body" size="small">
              Primary viewport
            </Typography>
          </div>
        </WorkspacePane>
        <WorkspacePane surface="surface" grow={false} scroll style={{ width: 260, padding: "var(--spacing-base)" }}>
          <Typography variant="label" size="small">
            Inspector
          </Typography>
          <Typography variant="body" size="small">
            Separated by one 1px hairline gutter with zero nested cards.
          </Typography>
        </WorkspacePane>
      </SplitWorkspace>
    </div>
  ),
};
