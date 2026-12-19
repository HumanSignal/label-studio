import type { Meta, StoryObj } from "@storybook/react";
import { CalendarBlankIcon, MagnifyingGlassIcon } from "@humansignal/icons";
import { useState } from "react";
import { Button } from "../button/button";
import { Typography } from "../typography/typography";
import { Input } from "./input";

const meta: Meta<typeof Input> = {
  title: "Inputs/Input",
  component: Input,
  args: { "aria-label": "Project name", placeholder: "Project name" },
  argTypes: {
    size: { control: "inline-radio", options: ["medium", "small", "smaller"] },
    type: { control: "select", options: ["text", "email", "url", "password", "number"] },
  },
};
export default meta;

/** Single-field stories render at a typical field width; grids set their own. */
const fieldWidth = (Story: () => React.ReactNode) => <div style={{ width: 320, maxWidth: "100%" }}>{Story()}</div>;
type Story = StoryObj<typeof Input>;

const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-tighter">
    <Typography variant="label" size="smaller" className="text-neutral-content-subtler">
      {label}
    </Typography>
    {children}
  </div>
);

export const Default: Story = { decorators: [fieldWidth] };

/** Every state side by side. Tab into a field to see the keyboard outline; a click only darkens the border. */
export const States: Story = {
  decorators: [(Story) => <div style={{ width: 720, maxWidth: "100%" }}>{Story()}</div>],
  render: () => (
    <div className="grid grid-cols-2 gap-base">
      <Cell label="Empty">
        <Input aria-label="Empty" placeholder="Project name" />
      </Cell>
      <Cell label="Filled">
        <Input aria-label="Filled" defaultValue="Sentiment review Q4" />
      </Cell>
      <Cell label="Invalid">
        <Input aria-label="Invalid" defaultValue="sentiment review!" invalid />
      </Cell>
      <Cell label="Disabled">
        <Input aria-label="Disabled" defaultValue="Managed by your organization" disabled />
      </Cell>
      <Cell label="Read-only">
        <Input aria-label="Read-only" value="org-2291-sentiment" readOnly />
      </Cell>
      <Cell label="Placeholder only">
        <Input aria-label="Placeholder only" placeholder="name@example.com" type="email" />
      </Cell>
    </div>
  ),
};

const SIZES = [
  { size: "medium", label: "Medium · 40px" },
  { size: "small", label: "Small · 32px" },
  { size: "smaller", label: "Smaller · 24px" },
] as const;

/** Heights match Button and Select: 40, 32 and 24px. The same three sizes with a leading and a trailing icon. */
export const Sizes: Story = {
  render: () => (
    <div className="grid grid-cols-3 gap-base" style={{ width: 840, maxWidth: "100%" }}>
      {(["Text only", "Leading icon", "Trailing icon"] as const).map((heading) => (
        <Typography key={heading} variant="label" size="small" className="text-neutral-content-subtle">
          {heading}
        </Typography>
      ))}
      {SIZES.map(({ size, label }) => [
        <Input key={`${size}-text`} aria-label={label} size={size} defaultValue={label} />,
        <Input
          key={`${size}-leading`}
          aria-label={`${label}, leading icon`}
          size={size}
          defaultValue={label}
          leading={<MagnifyingGlassIcon />}
        />,
        <Input
          key={`${size}-trailing`}
          aria-label={`${label}, trailing icon`}
          size={size}
          defaultValue={label}
          trailing={<CalendarBlankIcon />}
        />,
      ])}
    </div>
  ),
};

export const LeadingAndTrailing: Story = {
  decorators: [fieldWidth],
  render: () => (
    <div className="flex flex-col gap-base">
      <Input aria-label="Search members" placeholder="Search members" leading={<MagnifyingGlassIcon />} clearable />
      <Input aria-label="Webhook URL" leading="https://" defaultValue="hooks.example.com/ls" />
      <Input aria-label="Agreement threshold" type="number" defaultValue="80" trailing="%" />
    </div>
  ),
};

export const Clearable: Story = {
  decorators: [fieldWidth],
  render: function ClearableInput() {
    const [value, setValue] = useState("annotator");
    return <Input aria-label="Search" clearable value={value} onChange={(event) => setValue(event.target.value)} />;
  },
};

export const Password: Story = {
  decorators: [fieldWidth],
  args: { "aria-label": "Password", type: "password", revealable: true, defaultValue: "correct-horse-battery" },
};

function FetchedOnRevealField() {
  const [token, setToken] = useState("");
  const fetchToken = async () => {
    await new Promise((done) => setTimeout(done, 800));
    setToken("6f1c2b9e4d7a8035c1e2f4a6b8d0c2e4");
    return true;
  };
  return (
    <Input
      label="Bearer token"
      type="password"
      readOnly
      revealable
      onReveal={token ? undefined : fetchToken}
      copyable={Boolean(token)}
      value={token}
      placeholder={token ? undefined : "Hidden"}
      wrapperClassName="w-full"
    />
  );
}

/** A value the page fetches only when asked for: the eye waits for `onReveal`, then shows it. */
export const FetchedOnReveal: Story = {
  decorators: [fieldWidth],
  render: () => <FetchedOnRevealField />,
};

function StoredSecretForm() {
  const [value, setValue] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const save = () => {
    // What a form does after a successful save: the secret is stored and the field's value goes back to empty.
    setValue("");
    setSavedAt(new Date().toLocaleTimeString());
  };
  return (
    <div className="flex flex-col items-start gap-base">
      <Input
        label="Token"
        type="password"
        storedSecret
        value={value}
        onChange={(event) => setValue(event.target.value)}
        wrapperClassName="w-full"
      />
      <div className="flex items-center gap-base">
        <Button size="small" disabled={value === ""} onClick={save}>
          Save
        </Button>
        {savedAt && (
          <Typography variant="body" size="small" className="text-neutral-content-subtler">
            New token saved at {savedAt}
          </Typography>
        )}
      </div>
    </div>
  );
}

/**
 * A secret the API never sends back: shown as saved and not editable, with Change. Change opens an empty field;
 * Cancel, or leaving it empty, keeps the saved one. A new value stays until the form saves, then the field is saved
 * again.
 */
export const StoredSecret: Story = {
  decorators: [fieldWidth],
  render: () => <StoredSecretForm />,
};

export const Copyable: Story = {
  decorators: [fieldWidth],
  args: {
    "aria-label": "ACS URL",
    readOnly: true,
    copyable: true,
    value: "https://app.humansignal.com/sso/acs",
  },
};
