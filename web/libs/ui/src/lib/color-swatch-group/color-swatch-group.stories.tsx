import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { ColorSwatchGroup } from "./color-swatch-group";

const meta: Meta<typeof ColorSwatchGroup> = {
  title: "Inputs/ColorSwatchGroup",
  component: ColorSwatchGroup,
  decorators: [(Story) => <div style={{ width: 560, maxWidth: "100%" }}>{Story()}</div>],
};
export default meta;
type Story = StoryObj<typeof ColorSwatchGroup>;

const Controlled = (props: React.ComponentProps<typeof ColorSwatchGroup>) => {
  const [value, setValue] = useState(props.value ?? "#6D87F1");
  return <ColorSwatchGroup {...props} value={value} onValueChange={setValue} />;
};

/** Settings pages and dialogs: project, workspace colour. */
export const Default: Story = {
  render: () => <Controlled label="Color" />,
};

/** A custom colour chosen with the system picker. */
export const CustomColor: Story = {
  render: () => <Controlled label="Color" value="#2E8B57" />,
};

/** A small row for a menu or a card: the project card's colour switcher, the course colour. */
export const Condensed: Story = {
  render: () => <Controlled variant="condensed" aria-label="Project color" />,
};

export const WithoutCustomColor: Story = {
  render: () => <Controlled label="Color" allowCustom={false} />,
};

export const Disabled: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <ColorSwatchGroup label="Color" value="#FABA4C" disabled />
      <ColorSwatchGroup variant="condensed" aria-label="Project color" value="#FABA4C" disabled />
    </div>
  ),
};
