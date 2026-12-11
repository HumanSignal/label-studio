import { describe, expect, it, mock } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { TreeSelect, type TreeSelectNode, type TreeSelectProps } from "./index";

const makeNodes = (): TreeSelectNode[] => [
  {
    key: "ws-1",
    value: "ws-1",
    label: "Research",
    type: "workspace",
    color: "var(--color-accent-grape-base)",
    children: [
      { key: "ws-1-p-1", value: "ws-1-p-1", label: "Survey analysis", type: "project" },
      { key: "ws-1-p-2", value: "ws-1-p-2", label: "User interviews", type: "project" },
    ],
  },
  {
    key: "ws-2",
    value: "ws-2",
    label: "Operations",
    children: [{ key: "ws-2-p-3", value: "ws-2-p-3", label: "Vendor review" }],
  },
];

const renderTree = (props: Partial<TreeSelectProps> = {}) =>
  render(<TreeSelect nodes={makeNodes()} ariaLabel="Projects" defaultExpandedKeys={["ws-1"]} {...props} />);

const row = (name: string) => screen.getByRole("treeitem", { name });
const checkbox = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}` }) as HTMLInputElement;

describe("TreeSelect multiple selection", () => {
  it("keeps its own selection and cascades from a parent", () => {
    const onChange = mock();
    renderTree({ onChange });
    fireEvent.click(checkbox("Research"));
    expect(onChange.mock.calls[0][0].sort()).toEqual(["ws-1", "ws-1-p-1", "ws-1-p-2"]);
    expect(onChange.mock.calls[0][1].map((node: TreeSelectNode) => node.key)).toEqual(["ws-1", "ws-1-p-1", "ws-1-p-2"]);
    expect(checkbox("Survey analysis").checked).toBe(true);
    fireEvent.click(checkbox("Survey analysis"));
    expect(onChange.mock.calls[1][0]).toEqual(["ws-1-p-2"]);
    expect(row("Research")).toHaveAttribute("aria-checked", "mixed");
  });

  it("keeps parent and children apart with preventAutoChildSelection", () => {
    const onChange = mock();
    renderTree({ onChange, preventAutoChildSelection: true });
    fireEvent.click(checkbox("Research"));
    expect(onChange.mock.calls[0][0]).toEqual(["ws-1"]);
    expect(checkbox("Survey analysis").checked).toBe(false);
  });

  it("follows controlled selectedValues", () => {
    const { rerender } = render(
      <TreeSelect nodes={makeNodes()} ariaLabel="Projects" defaultExpandedKeys={["ws-1"]} selectedValues={[]} />,
    );
    fireEvent.click(checkbox("Survey analysis"));
    expect(checkbox("Survey analysis").checked).toBe(false);
    rerender(
      <TreeSelect
        nodes={makeNodes()}
        ariaLabel="Projects"
        defaultExpandedKeys={["ws-1"]}
        selectedValues={["ws-1-p-1"]}
      />,
    );
    expect(checkbox("Survey analysis").checked).toBe(true);
  });

  it("draws typed icons and no checkbox with rowCheckbox off, while the label still toggles", () => {
    const onChange = mock();
    const { container } = renderTree({ onChange, rowCheckbox: false });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByTestId("tree-select-workspace-icon").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByTestId("tree-select-project-icon").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(within(row("Survey analysis")).getByTestId("taxonomy-tree-row-label"));
    expect(onChange.mock.calls[0][0]).toEqual(["ws-1-p-1"]);
  });

  it("renders rows through renderNode with their state", () => {
    renderTree({
      defaultSelectedValues: ["ws-1-p-1"],
      renderNode: (node, state) => (
        <span data-testid={`cell-${node.key}`}>{`${String(node.label)}:${state.checkState}:${state.depth}`}</span>
      ),
    });
    expect(screen.getByTestId("cell-ws-1-p-1")).toHaveTextContent("Survey analysis:checked:1");
    expect(screen.getByTestId("cell-ws-1")).toHaveTextContent("Research:indeterminate:0");
  });
});

describe("TreeSelect row redraws", () => {
  it("redraws only the rows a pick changes", () => {
    const untouched = mock(() => "Operations");
    const nodes = makeNodes();
    nodes[1] = { ...nodes[1], ariaLabel: "Operations", renderLabel: untouched };
    render(<TreeSelect nodes={nodes} ariaLabel="Projects" defaultExpandedKeys={["ws-1"]} />);
    const before = untouched.mock.calls.length;
    fireEvent.click(checkbox("Survey analysis"));
    expect(checkbox("Survey analysis").checked).toBe(true);
    expect(untouched.mock.calls.length).toBe(before);
  });
});

describe("TreeSelect single selection", () => {
  it("draws radios on leaves only and keeps one value", () => {
    const onChange = mock();
    renderTree({ selection: "single", onChange });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(row("Research")).not.toHaveAttribute("aria-checked");
    expect(screen.getByRole("tree")).toHaveAttribute("aria-multiselectable", "false");
    fireEvent.click(screen.getByRole("radio", { name: "Select Survey analysis" }));
    fireEvent.click(screen.getByRole("radio", { name: "Select User interviews" }));
    expect(onChange.mock.calls.map((call) => call[0])).toEqual([["ws-1-p-1"], ["ws-1-p-2"]]);
    expect(row("User interviews")).toHaveAttribute("aria-checked", "true");
    expect(row("Survey analysis")).toHaveAttribute("aria-checked", "false");
  });

  it("opens a parent row from its label and from Enter", () => {
    renderTree({ selection: "single", defaultExpandedKeys: [] });
    fireEvent.click(within(row("Operations")).getByTestId("taxonomy-tree-row-label"));
    expect(row("Operations")).toHaveAttribute("aria-expanded", "true");
    act(() => row("Research").focus());
    fireEvent.keyDown(row("Research"), { key: "Enter" });
    expect(row("Research")).toHaveAttribute("aria-expanded", "true");
  });
});

describe("TreeSelect read-only", () => {
  it("draws no control and selects nothing by click or keyboard", () => {
    const onChange = mock();
    renderTree({ selection: "none", onChange, defaultSelectedValues: ["ws-1-p-1"] });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(row("Survey analysis")).not.toHaveAttribute("aria-checked");
    fireEvent.click(within(row("Survey analysis")).getByTestId("taxonomy-tree-row-label"));
    act(() => row("Survey analysis").focus());
    fireEvent.keyDown(row("Survey analysis"), { key: "Enter" });
    fireEvent.keyDown(row("Survey analysis"), { key: " " });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("still expands, collapses and moves with the same keys", () => {
    renderTree({ selection: "none", defaultExpandedKeys: [] });
    const research = row("Research");
    act(() => research.focus());
    fireEvent.keyDown(research, { key: "ArrowRight" });
    expect(research).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(research, { key: "ArrowDown" });
    expect(row("Survey analysis")).toHaveFocus();
    fireEvent.keyDown(row("Survey analysis"), { key: "ArrowLeft" });
    expect(research).toHaveFocus();
    fireEvent.keyDown(research, { key: "Enter" });
    expect(research).toHaveAttribute("aria-expanded", "false");
  });
});

describe("TreeSelect keyboard model", () => {
  for (const selection of ["multiple", "single", "none"] as const) {
    it(`moves with arrows, Home and End in ${selection} selection`, () => {
      renderTree({ selection });
      act(() => row("Research").focus());
      fireEvent.keyDown(row("Research"), { key: "ArrowDown" });
      expect(row("Survey analysis")).toHaveFocus();
      fireEvent.keyDown(row("Survey analysis"), { key: "End" });
      expect(row("Operations")).toHaveFocus();
      fireEvent.keyDown(row("Operations"), { key: "Home" });
      expect(row("Research")).toHaveFocus();
    });
  }
});

describe("TreeSelect lazy children", () => {
  function Lazy({ onExpand }: { onExpand: (node: TreeSelectNode) => Promise<void> }) {
    const [nodes, setNodes] = useState<TreeSelectNode[]>([
      { key: "ws", value: "ws", label: "Workspace", isLeaf: false, footer: <span>Load more projects</span> },
    ]);
    return (
      <TreeSelect
        nodes={nodes}
        ariaLabel="Lazy"
        onExpand={async (node) => {
          await onExpand(node);
          setNodes([{ ...nodes[0], children: [{ key: "ws-p", value: "ws-p", label: "Loaded project" }] }]);
        }}
      />
    );
  }

  it("shows a loading row while children load, then the children and the node footer", async () => {
    let finish = () => {};
    const onExpand = mock(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Lazy onExpand={onExpand} />);
    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId("tree-select-node-loading")).toBeInTheDocument();
    await act(async () => finish());
    expect(await screen.findByRole("treeitem", { name: "Loaded project" })).toBeInTheDocument();
    expect(screen.queryByTestId("tree-select-node-loading")).toBeNull();
    expect(screen.getByTestId("tree-select-node-footer")).toHaveTextContent("Load more projects");
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it("steps over the footer row with the arrow keys", () => {
    const nodes: TreeSelectNode[] = [
      {
        key: "a",
        value: "a",
        label: "A",
        footer: <span>More</span>,
        children: [{ key: "a-1", value: "a-1", label: "A1" }],
      },
      { key: "b", value: "b", label: "B" },
    ];
    render(<TreeSelect nodes={nodes} ariaLabel="T" defaultExpandedKeys={["a"]} />);
    act(() => row("A1").focus());
    fireEvent.keyDown(row("A1"), { key: "ArrowDown" });
    expect(row("B")).toHaveFocus();
  });
});

describe("TreeSelect list options", () => {
  it("reports scrolling and shows the empty state", () => {
    const onListScroll = mock();
    const { rerender } = render(<TreeSelect nodes={makeNodes()} ariaLabel="T" onListScroll={onListScroll} />);
    fireEvent.scroll(screen.getByRole("tree"), { target: { scrollTop: 12 } });
    expect(onListScroll.mock.calls[0][0]).toMatchObject({ scrollTop: 12 });
    rerender(<TreeSelect nodes={[]} ariaLabel="T" emptyState={<span>Nothing here</span>} />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });

  it("caps the list at listMaxHeight", () => {
    render(<TreeSelect nodes={makeNodes()} ariaLabel="T" listMaxHeight={600} />);
    expect(screen.getByRole("tree").style.maxHeight).toBe("600px");
  });

  it("hides top-level nodes through hiddenNodeFilter", () => {
    renderTree({ hiddenNodeFilter: (node) => node.key === "ws-2" });
    expect(screen.queryByRole("treeitem", { name: "Operations" })).toBeNull();
  });
});

describe("TreeSelect dropdown", () => {
  const renderDropdown = (props: Partial<TreeSelectProps> = {}) =>
    render(
      <TreeSelect
        nodes={makeNodes()}
        display="dropdown"
        placeholder="Select projects"
        triggerProps={{ "data-testid": "trigger" }}
        defaultExpandedKeys={["ws-1"]}
        {...props}
      />,
    );
  const openDropdown = async () => {
    fireEvent.click(screen.getByTestId("trigger"));
    await screen.findByRole("tree");
  };

  it("shows the placeholder, opens a tree named after it and shows picks as badges", async () => {
    renderDropdown();
    const trigger = screen.getByTestId("trigger");
    expect(trigger).toHaveTextContent("Select projects");
    expect(trigger).toHaveAttribute("aria-haspopup", "tree");
    await openDropdown();
    expect(screen.getByRole("tree", { name: "Select projects" })).toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    fireEvent.click(checkbox("Research"));
    expect(screen.getAllByTestId("tree-select-tag").map((tag) => tag.textContent)).toEqual(["Research"]);
  });

  it("opens from the keyboard", async () => {
    renderDropdown();
    fireEvent.keyDown(screen.getByTestId("trigger"), { key: "Enter" });
    expect(await screen.findByRole("tree")).toBeInTheDocument();
  });

  it("does not open when disabled", () => {
    renderDropdown({ disabled: true });
    fireEvent.click(screen.getByTestId("trigger"));
    expect(screen.queryByRole("tree")).toBeNull();
  });

  it("narrows the tree on a client search and expands the parents of a match", async () => {
    renderDropdown({ searchable: true, defaultExpandedKeys: [] });
    await openDropdown();
    fireEvent.change(screen.getByRole("textbox", { name: "Search..." }), { target: { value: "vendor" } });
    expect(await screen.findByRole("treeitem", { name: "Vendor review" })).toBeInTheDocument();
    expect(screen.queryByRole("treeitem", { name: "Research" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Search..." }), { target: { value: "zzz" } });
    expect(await screen.findByText("No results found.")).toBeInTheDocument();
  });

  it("lists flat matches with their path", async () => {
    renderDropdown({ searchable: true, searchResults: "flat" });
    await openDropdown();
    fireEvent.change(screen.getByRole("textbox", { name: "Search..." }), { target: { value: "vendor" } });
    const match = await screen.findByRole("treeitem", { name: "Vendor review" });
    expect(match).toHaveTextContent("Operations");
    expect(match).toHaveAttribute("aria-level", "1");
  });

  it("only reports the query in server search", async () => {
    const onSearch = mock();
    renderDropdown({ searchable: true, searchMode: "server", onSearch });
    await openDropdown();
    fireEvent.change(screen.getByRole("textbox", { name: "Search..." }), { target: { value: "vendor" } });
    expect(onSearch).toHaveBeenCalledWith("vendor");
    expect(screen.getByRole("treeitem", { name: "Research" })).toBeInTheDocument();
  });

  it("moves from the search field into the rows with ArrowDown", async () => {
    renderDropdown({ searchable: true });
    await openDropdown();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Search..." }), { key: "ArrowDown" });
    expect(row("Research")).toHaveFocus();
  });

  it("holds picks until Apply and drops them when closed without it", async () => {
    const onChange = mock();
    renderDropdown({ requireApply: true, onChange });
    await openDropdown();
    const apply = screen.getByTestId("tree-select-apply");
    expect(apply).toBeDisabled();
    fireEvent.click(checkbox("Survey analysis"));
    expect(onChange).not.toHaveBeenCalled();
    expect(apply).not.toBeDisabled();
    fireEvent.keyDown(screen.getByTestId("tree-select-panel"), { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("trigger")).toHaveAttribute("aria-expanded", "false"));
    await openDropdown();
    expect(checkbox("Survey analysis").checked).toBe(false);
    fireEvent.click(checkbox("Survey analysis"));
    fireEvent.click(screen.getByTestId("tree-select-apply"));
    expect(onChange.mock.calls[0][0]).toEqual(["ws-1-p-1"]);
  });

  it("selects everything from the all row and names it in the trigger", async () => {
    const onChange = mock();
    renderDropdown({ allLabel: "All workspaces", onChange });
    await openDropdown();
    fireEvent.click(checkbox("All workspaces"));
    expect(onChange.mock.calls[0][0]).toHaveLength(5);
    expect(screen.getByTestId("tree-select-tag")).toHaveTextContent("All workspaces");
    fireEvent.click(checkbox("All workspaces"));
    expect(onChange.mock.calls[1][0]).toEqual([]);
  });

  it("closes on a single pick and shows its label", async () => {
    const onChange = mock();
    renderDropdown({ selection: "single", onChange });
    await openDropdown();
    fireEvent.click(screen.getByRole("radio", { name: "Select Survey analysis" }));
    expect(onChange.mock.calls[0][0]).toEqual(["ws-1-p-1"]);
    await waitFor(() => expect(screen.getByTestId("trigger")).toHaveAttribute("aria-expanded", "false"));
    expect(screen.getByTestId("trigger")).toHaveTextContent("Survey analysis");
  });

  it("draws the read-only tree behind a custom trigger, with no Apply", async () => {
    renderDropdown({ selection: "none", requireApply: true, selectionTrigger: <span>2 projects</span> });
    expect(screen.getByTestId("trigger")).toHaveTextContent("2 projects");
    await openDropdown();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByTestId("tree-select-apply")).toBeNull();
  });

  it("renders the header, list meta, list header and a footer built from the api", async () => {
    const onChange = mock();
    renderDropdown({
      onChange,
      requireApply: true,
      header: <div>Match any</div>,
      listMeta: "1 of 20 skills",
      listHeader: <div>Skill</div>,
      footer: ({ values, apply, clear, hasPendingChanges }) => (
        <div>
          <span data-testid="note">{values.length} selected</span>
          <button type="button" onClick={clear}>
            Clear
          </button>
          <button type="button" onClick={apply} disabled={!hasPendingChanges}>
            Apply now
          </button>
        </div>
      ),
    });
    await openDropdown();
    expect(screen.getByText("Match any")).toBeInTheDocument();
    expect(screen.getByTestId("tree-select-list-meta")).toHaveTextContent("1 of 20 skills");
    expect(screen.getByText("Skill")).toBeInTheDocument();
    fireEvent.click(checkbox("Survey analysis"));
    expect(screen.getByTestId("note")).toHaveTextContent("1 selected");
    fireEvent.click(screen.getByText("Clear"));
    expect(screen.getByTestId("note")).toHaveTextContent("0 selected");
    fireEvent.click(checkbox("User interviews"));
    fireEvent.click(screen.getByText("Apply now"));
    expect(onChange.mock.calls[0][0]).toEqual(["ws-1-p-2"]);
  });

  it("reports opening and closing, and shows the loading state", async () => {
    const onToggle = mock();
    renderDropdown({ onToggle, isLoading: true });
    fireEvent.click(screen.getByTestId("trigger"));
    expect(await screen.findByTestId("tree-select-loading")).toBeInTheDocument();
    expect(onToggle).toHaveBeenCalledWith(true);
  });
});
