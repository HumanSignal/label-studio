import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { ChoiceChip } from "./choice-chip";

const meta: Meta<typeof ChoiceChip> = {
  component: ChoiceChip,
  title: "Inputs/ChoiceChip",
  parameters: {
    docs: {
      description: {
        component:
          "A selectable chip for labeling palettes and answer choices: one (radio) or several (checkbox) selected, with an optional label colour dot, alias and hotkey.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof ChoiceChip>;

const LABELS = [
  { value: "Vehicle", color: "#3E6FE3", hotkey: "1" },
  { value: "Zone", color: "#0D8562", hotkey: "2" },
  { value: "Person", color: "#DC3E42", hotkey: "3" },
];

function Palette({ multiple = false, size }: { multiple?: boolean; size?: "medium" | "small" | "smaller" }) {
  const [selected, setSelected] = useState<string[]>(["Zone"]);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-tight)" }}>
      {LABELS.map((label) => (
        <ChoiceChip
          key={label.value}
          label={label.value}
          color={label.color}
          hotkey={label.hotkey}
          size={size}
          multiple={multiple}
          selected={selected.includes(label.value)}
          onClick={() =>
            setSelected((current) =>
              multiple
                ? current.includes(label.value)
                  ? current.filter((v) => v !== label.value)
                  : [...current, label.value]
                : [label.value],
            )
          }
        />
      ))}
    </div>
  );
}

export const SingleSelect: Story = { render: () => <Palette /> };
export const MultiSelect: Story = { render: () => <Palette multiple /> };
export const Sizes: Story = {
  render: () => (
    <div style={{ display: "grid", gap: "var(--spacing-base)" }}>
      <Palette size="medium" />
      <Palette size="small" />
      <Palette size="smaller" />
    </div>
  ),
};

export const WithoutColour: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "var(--spacing-tight)" }}>
      <ChoiceChip label="Positive" selected onClick={() => {}} />
      <ChoiceChip label="Negative" selected={false} onClick={() => {}} />
      <ChoiceChip label="Disabled" selected={false} disabled tooltip="Maximum usages reached" />
    </div>
  ),
};

export const LegacySolidSelection: Story = {
  render: () => <ChoiceChip label="Solid legacy selection" color="#3E6FE3" selectedColor="#ffffff" selected />,
};

export const WrappingLabel: Story = {
  render: () => (
    <div style={{ width: 180 }}>
      <ChoiceChip
        wrap
        label="A long label that wraps onto several lines in a sidebar"
        color="#0D8562"
        hotkey="q"
        selected={false}
        onClick={() => {}}
      />
    </div>
  ),
};
