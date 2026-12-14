import type { Meta, StoryObj } from "@storybook/react";
import { SlidersHorizontalIcon, EyeIcon, PlusIcon } from "@humansignal/icons";
import { Button } from "../button/button";
import { Toggle } from "../toggle/toggle";
import { Typography } from "../typography/typography";
import { EditorToolbar, EditorToolbarGroup, EditorToolbarMenu, EditorToolbarSeparator } from "./editor-toolbar";

const meta: Meta<typeof EditorToolbar> = {
  component: EditorToolbar,
  title: "Layout/EditorToolbar",
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof EditorToolbar>;

export const Default: Story = {
  render: () => (
    <EditorToolbar
      start={
        <EditorToolbarGroup>
          <Button variant="neutral" look="outlined" size="small" leading={<PlusIcon />}>
            Add Region
          </Button>
          <EditorToolbarSeparator />
          <EditorToolbarMenu id="view" label="View" leading={<EyeIcon />}>
            <Typography variant="label" size="small">
              Viewport Overlays
            </Typography>
            <Toggle label="Show labels" checked onChange={() => {}} />
            <Toggle label="Show pixel grid" checked={false} onChange={() => {}} />
          </EditorToolbarMenu>
          <EditorToolbarMenu id="display" label="Display" leading={<SlidersHorizontalIcon />}>
            <Typography variant="label" size="small">
              Rendering
            </Typography>
            <Toggle label="High contrast outlines" checked={false} onChange={() => {}} />
          </EditorToolbarMenu>
        </EditorToolbarGroup>
      }
      end={
        <EditorToolbarGroup>
          <Typography variant="body" size="small">
            100%
          </Typography>
        </EditorToolbarGroup>
      }
    />
  ),
};
