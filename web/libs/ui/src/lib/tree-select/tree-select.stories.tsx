import type { Meta, StoryObj } from "@storybook/react";
import { useMemo, useState } from "react";
import { Badge } from "../badge/badge";
import { Button } from "../button/button";
import { Checkbox } from "../checkbox/checkbox";
import { SegmentedControl } from "../segmented-control/segmented-control";
import { SummaryLabel } from "../summary-label/summary-label";
import { Typography } from "../typography/typography";
import { TreeSelect, type TreeSelectNode, treeNodesFromSchema } from "./index";

const meta: Meta<typeof TreeSelect> = {
  component: TreeSelect,
  title: "Inputs/TreeSelect",
  parameters: { layout: "padded" },
  argTypes: {
    selection: { control: "inline-radio", options: ["multiple", "single", "none"] },
    display: { control: "inline-radio", options: ["inline", "dropdown"] },
    size: { control: "inline-radio", options: ["medium", "small", "smaller"] },
  },
};

export default meta;
type Story = StoryObj<typeof TreeSelect>;

const project = (workspace: string, id: string, label: string): TreeSelectNode => ({
  key: `${workspace}-${id}`,
  value: `${workspace}-${id}`,
  label,
  type: "project",
  isLeaf: true,
});

const WORKSPACES: TreeSelectNode[] = [
  {
    key: "1",
    value: "1",
    label: "Research",
    type: "workspace",
    color: "var(--color-accent-grape-base)",
    children: [
      project("1", "101", "Survey analysis"),
      project("1", "102", "User interviews"),
      project("1", "103", "Sentiment review"),
    ],
  },
  {
    key: "2",
    value: "2",
    label: "Operations",
    type: "workspace",
    color: "var(--color-accent-kale-base)",
    children: [project("2", "201", "Vendor review"), project("2", "202", "Invoice extraction")],
  },
  {
    key: "3",
    value: "3",
    label: "Support",
    type: "workspace",
    color: "var(--color-accent-mango-base)",
    children: [project("3", "301", "Ticket triage")],
  },
  { key: "4", value: "4", label: "Archive", type: "workspace", isLeaf: true, disabled: true },
];

const Frame = ({ children }: { children: React.ReactNode }) => <div className="w-[360px]">{children}</div>;

/** Check any number of rows. A parent brings its children; the trigger shows the picks. */
export const Multiple: Story = {
  render: (args) => (
    <Frame>
      <TreeSelect
        {...args}
        nodes={WORKSPACES}
        display="dropdown"
        placeholder="Select projects"
        searchable
        defaultExpandedKeys={["1"]}
        defaultSelectedValues={["1-101", "2", "2-201", "2-202"]}
      />
    </Frame>
  ),
};

/** One value: radios on the leaves, parents only open, and the dropdown closes on a pick. */
export const Single: Story = {
  render: (args) => (
    <Frame>
      <TreeSelect
        {...args}
        nodes={WORKSPACES}
        display="dropdown"
        selection="single"
        placeholder="Select a project"
        searchable
        defaultExpandedKeys={["1"]}
        defaultSelectedValues={["1-102"]}
      />
    </Frame>
  ),
};

/** A tree to look at: no checkbox or radio, no Apply, rows at full contrast. The trigger is a SummaryLabel. */
export const ReadOnly: Story = {
  render: (args) => (
    <Frame>
      <TreeSelect
        {...args}
        nodes={WORKSPACES.slice(0, 3)}
        display="dropdown"
        selection="none"
        defaultExpandedKeys={["1", "2"]}
        listMeta="3 workspaces, 6 projects"
        selectionTrigger={
          <SummaryLabel items={WORKSPACES.slice(0, 3).map((node) => ({ id: node.key, label: String(node.label) }))} />
        }
      />
    </Frame>
  ),
};

/** Picks wait for Apply; closing the dropdown drops them. The first row selects everything. */
export const WithApplyAndAll: Story = {
  render: (args) => (
    <Frame>
      <TreeSelect
        {...args}
        nodes={WORKSPACES}
        display="dropdown"
        placeholder="Select projects"
        allLabel="All workspaces"
        requireApply
        searchable
        defaultExpandedKeys={["1"]}
      />
    </Frame>
  ),
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Children load when a workspace opens. A node footer pages them. */
export const Lazy: Story = {
  render: (args) => {
    const [loaded, setLoaded] = useState<Record<string, number>>({});
    const nodes = useMemo(
      () =>
        WORKSPACES.slice(0, 3).map((workspace): TreeSelectNode => {
          const count = loaded[workspace.key];
          return {
            ...workspace,
            isLeaf: false,
            children: count
              ? Array.from({ length: count }, (_, i) => project(workspace.key, String(i + 1), `Project ${i + 1}`))
              : undefined,
            footer:
              count && count < 9 ? (
                <Button
                  look="ghost"
                  size="smaller"
                  onClick={() => setLoaded((state) => ({ ...state, [workspace.key]: count + 3 }))}
                >
                  Load more projects
                </Button>
              ) : undefined,
          };
        }),
      [loaded],
    );
    return (
      <Frame>
        <TreeSelect
          {...args}
          nodes={nodes}
          display="dropdown"
          placeholder="Select projects"
          preventAutoChildSelection
          onExpand={async (node) => {
            await wait(900);
            setLoaded((state) => ({ ...state, [node.key]: 3 }));
          }}
        />
      </Frame>
    );
  },
};

/** The server narrows the list: the tree reports the query and draws what comes back. */
export const ServerSearch: Story = {
  render: (args) => {
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);
    const nodes = useMemo(() => {
      const needle = query.trim().toLowerCase();
      if (!needle) return WORKSPACES;
      return WORKSPACES.flatMap((workspace) => {
        const children = (workspace.children ?? []).filter((child) =>
          String(child.label).toLowerCase().includes(needle),
        );
        return children.length ? [{ ...workspace, children }] : [];
      });
    }, [query]);
    return (
      <Frame>
        <TreeSelect
          {...args}
          nodes={nodes}
          display="dropdown"
          placeholder="Select projects"
          searchable
          searchMode="server"
          searchPlaceholder="Search projects on the server"
          isLoading={loading}
          expandedKeys={nodes.map((node) => node.key)}
          onSearch={async (value) => {
            setLoading(true);
            await wait(500);
            setQuery(value);
            setLoading(false);
          }}
        />
      </Frame>
    );
  },
};

/** A client search that lists matches flat, each with its path below. */
export const FlatSearch: Story = {
  render: (args) => (
    <Frame>
      <TreeSelect
        {...args}
        nodes={WORKSPACES}
        display="dropdown"
        placeholder="Select projects"
        searchable
        searchResults="flat"
        searchPlaceholder="Type “review”"
      />
    </Frame>
  ),
};

type SkillStatus = "verified" | "self" | "failed";
const STATUSES: { id: SkillStatus; label: string; variant: "positive" | "neutral" | "negative" }[] = [
  { id: "verified", label: "Verified", variant: "positive" },
  { id: "self", label: "Self-reported", variant: "neutral" },
  { id: "failed", label: "Failed", variant: "negative" },
];

const SKILLS: TreeSelectNode[] = [
  {
    key: "lang",
    value: "lang",
    label: "Languages spoken",
    children: [
      { key: "lang-en", value: "lang-en", label: "English" },
      { key: "lang-es", value: "lang-es", label: "Spanish" },
      { key: "lang-de", value: "lang-de", label: "German" },
    ],
  },
  {
    key: "domain",
    value: "domain",
    label: "Domain",
    children: [
      { key: "domain-med", value: "domain-med", label: "Medical" },
      { key: "domain-legal", value: "domain-legal", label: "Legal" },
    ],
  },
];

/**
 * Rows whose selection is driven by their own cells: no row checkbox, three status boxes per skill, an operator above
 * the search, a column header over the rows and a footer with the note, Clear and Apply.
 */
export const WithRowCells: Story = {
  render: (args) => {
    const [operator, setOperator] = useState("any");
    const [picked, setPicked] = useState<Record<string, SkillStatus[]>>({ "lang-en": ["verified"] });
    const [applied, setApplied] = useState(1);
    const count = Object.values(picked).filter((statuses) => statuses.length).length;
    const toggle = (key: string, status: SkillStatus) =>
      setPicked((state) => {
        const current = state[key] ?? [];
        return {
          ...state,
          [key]: current.includes(status) ? current.filter((s) => s !== status) : [...current, status],
        };
      });
    return (
      <div className="w-[520px]">
        <TreeSelect
          {...args}
          nodes={SKILLS}
          display="dropdown"
          rowCheckbox={false}
          searchable
          searchResults="flat"
          defaultExpandedKeys={["lang", "domain"]}
          selectedValues={Object.keys(picked).filter((key) => picked[key].length)}
          selectionTrigger={applied ? `${applied} skill${applied === 1 ? "" : "s"}` : "Any skill"}
          onChange={(values) =>
            setPicked((state) => {
              const next: Record<string, SkillStatus[]> = {};
              for (const value of values) {
                if (SKILLS.some((group) => group.value === value)) continue;
                next[value] = state[value]?.length ? state[value] : STATUSES.map((status) => status.id);
              }
              return next;
            })
          }
          preventAutoChildSelection
          header={
            <div className="px-tight pt-tight">
              <SegmentedControl
                size="small"
                fullWidth
                value={operator}
                onChange={setOperator}
                options={[
                  { value: "any", label: "Match any" },
                  { value: "all", label: "Match all" },
                ]}
              />
            </div>
          }
          listHeader={
            <div className="border-b border-neutral-border px-tighter py-tighter">
              <div className="flex items-center gap-tight pl-base pr-tight">
                <span className="flex min-w-0 flex-1 items-center gap-tight px-tight">
                  <Typography variant="label" size="smaller" className="flex-1 text-neutral-content-subtler">
                    Skill
                  </Typography>
                  {STATUSES.map((status) => (
                    <span key={status.id} className="flex w-24 justify-center">
                      <Badge size="small" variant={status.variant}>
                        {status.label}
                      </Badge>
                    </span>
                  ))}
                </span>
              </div>
            </div>
          }
          renderNode={(node) => (
            <span className="flex w-full items-center gap-tight">
              <span className="min-w-0 flex-1 truncate">{node.label}</span>
              {node.children?.length
                ? null
                : STATUSES.map((status) => (
                    <span
                      key={status.id}
                      data-tree-row-action
                      className="flex w-24 justify-center"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Checkbox
                        checked={picked[node.key]?.includes(status.id) ?? false}
                        ariaLabel={`${String(node.label)}: ${status.label}`}
                        onChange={() => toggle(node.key, status.id)}
                      />
                    </span>
                  ))}
            </span>
          )}
          footer={
            <div className="flex items-center gap-tight border-t border-neutral-border p-tight">
              <Typography size="small" className="flex-1 text-neutral-content-subtler">
                {count} selected
              </Typography>
              <Button look="outlined" variant="neutral" size="small" onClick={() => setPicked({})}>
                Clear
              </Button>
              <Button size="small" onClick={() => setApplied(count)}>
                Apply
              </Button>
            </div>
          }
        />
      </div>
    );
  },
};

/** The trigger in the three control sizes. */
export const Sizes: Story = {
  render: (args) => (
    <div className="flex w-[360px] flex-col gap-base">
      {(["medium", "small", "smaller"] as const).map((size) => (
        <TreeSelect
          {...args}
          key={size}
          size={size}
          nodes={WORKSPACES}
          display="dropdown"
          placeholder="Select projects"
          defaultSelectedValues={["1-101"]}
        />
      ))}
    </div>
  ),
};

/** The tree drawn in place, with no trigger. The three selection modes side by side. */
export const Inline: Story = {
  render: (args) => (
    <div className="flex gap-wide">
      {(["multiple", "single", "none"] as const).map((selection) => (
        <div key={selection} className="w-[280px]">
          <Typography variant="label" size="small" className="mb-tight text-neutral-content-subtler">
            selection="{selection}"
          </Typography>
          <TreeSelect
            {...args}
            nodes={WORKSPACES}
            selection={selection}
            ariaLabel={`Projects, ${selection}`}
            defaultExpandedKeys={["1"]}
            defaultSelectedValues={selection === "single" ? ["1-102"] : ["1-101", "1-102"]}
          />
        </div>
      ))}
    </div>
  ),
};

type WorkspaceRecord = { id: number; title: string; projects: { id: number; title: string }[] };
const RECORDS: WorkspaceRecord[] = [
  {
    id: 1,
    title: "Product",
    projects: [
      { id: 101, title: "Onboarding" },
      { id: 102, title: "Billing" },
    ],
  },
  { id: 2, title: "Marketing", projects: [{ id: 201, title: "Campaigns" }] },
];

/** Records turned into nodes with `treeNodesFromSchema`: the values are the path ids MultiTreeSelect emits. */
export const FromSchema: Story = {
  render: (args) => {
    const nodes = useMemo(
      () =>
        treeNodesFromSchema(RECORDS, {
          id: "id",
          label: "title",
          children: { projects: { id: "id", label: "title" } },
        }),
      [],
    );
    const [values, setValues] = useState<string[]>(["1-101"]);
    return (
      <Frame>
        <TreeSelect
          {...args}
          nodes={nodes}
          display="dropdown"
          placeholder="Select projects"
          selectedValues={values}
          onChange={setValues}
          defaultExpandedKeys={["1"]}
        />
        <Typography size="small" className="mt-tight text-neutral-content-subtler">
          Values: {values.join(", ") || "none"}
        </Typography>
      </Frame>
    );
  },
};
