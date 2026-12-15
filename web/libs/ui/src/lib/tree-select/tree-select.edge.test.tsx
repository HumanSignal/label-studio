import { describe, expect, it, mock } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { TreeSelect, type TreeSelectNode } from "./index";

const makeNodes = (): TreeSelectNode[] => [
  {
    key: "ws-1",
    value: "ws-1",
    label: "Research",
    children: [
      { key: "ws-1-p-1", value: "ws-1-p-1", label: "Survey analysis" },
      { key: "ws-1-p-2", value: "ws-1-p-2", label: "User interviews" },
    ],
  },
  {
    key: "ws-2",
    value: "ws-2",
    label: "Operations",
    children: [{ key: "ws-2-p-3", value: "ws-2-p-3", label: "Vendor review" }],
  },
];

const lazyNodes = (): TreeSelectNode[] => [{ key: "ws", value: "ws", label: "Lazy", isLeaf: false }];
const lazyLoaded = (): TreeSelectNode[] => [
  {
    key: "ws",
    value: "ws",
    label: "Lazy",
    isLeaf: false,
    children: [
      { key: "a", value: "a", label: "A" },
      { key: "b", value: "b", label: "B" },
    ],
  },
];

const row = (name: string) => screen.getByRole("treeitem", { name });
const checkbox = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}` }) as HTMLInputElement;
const expander = () => screen.getByRole("button", { name: /^(Expand|Collapse)$/ });
const last = (fn: ReturnType<typeof mock>) => fn.mock.calls[fn.mock.calls.length - 1][0] as string[];

describe("TreeSelect All row", () => {
  it("keeps a selected value the user cannot toggle", () => {
    const nodes = makeNodes();
    nodes[1].children![0].disabled = true;
    const onChange = mock();
    render(
      <TreeSelect
        nodes={nodes}
        ariaLabel="Projects"
        allLabel="All"
        defaultSelectedValues={["ws-2-p-3", "ws-1-p-1"]}
        onChange={onChange}
      />,
    );
    fireEvent.click(checkbox("All"));
    expect(last(onChange)).toContain("ws-2-p-3");
    expect(last(onChange)).toContain("ws-1-p-2");
    fireEvent.click(checkbox("All"));
    expect(last(onChange)).toEqual(["ws-2-p-3"]);
  });

  it("keeps a selected value that hiddenNodeFilter hides", () => {
    const onChange = mock();
    render(
      <TreeSelect
        nodes={makeNodes()}
        ariaLabel="Projects"
        allLabel="All"
        hiddenNodeFilter={(node) => node.key === "ws-2"}
        defaultSelectedValues={["ws-2-p-3"]}
        onChange={onChange}
      />,
    );
    expect(row("All")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(checkbox("All"));
    expect(last(onChange)).toContain("ws-2-p-3");
    expect(row("All")).toHaveAttribute("aria-checked", "true");
  });
});

describe("TreeSelect cascade", () => {
  it("draws the children of a selected parent as selected", () => {
    const onChange = mock();
    render(
      <TreeSelect
        nodes={makeNodes()}
        ariaLabel="Projects"
        defaultExpandedKeys={["ws-1"]}
        selectedValues={["ws-1"]}
        onChange={onChange}
      />,
    );
    expect(row("Survey analysis")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(checkbox("Survey analysis"));
    expect(last(onChange)).toEqual(["ws-1-p-2"]);
  });

  it("selects children that load under a selected parent", async () => {
    function Lazy() {
      const [nodes, setNodes] = useState(lazyNodes);
      const [values, setValues] = useState<string[]>([]);
      return (
        <TreeSelect
          nodes={nodes}
          ariaLabel="Projects"
          selectedValues={values}
          onChange={setValues}
          onExpand={async () => setNodes(lazyLoaded())}
        />
      );
    }
    render(<Lazy />);
    fireEvent.click(checkbox("Lazy"));
    await act(async () => fireEvent.click(expander()));
    expect(await screen.findByRole("treeitem", { name: "A" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(checkbox("A"));
    expect(row("A")).toHaveAttribute("aria-checked", "false");
    expect(row("B")).toHaveAttribute("aria-checked", "true");
    expect(row("Lazy")).toHaveAttribute("aria-checked", "mixed");
  });

  it("does not select a parent from a server search that returned some of its children", () => {
    const onChange = mock();
    render(
      <TreeSelect
        searchable
        searchMode="server"
        ariaLabel="Projects"
        defaultExpandedKeys={["ws-1"]}
        onChange={onChange}
        nodes={[
          {
            key: "ws-1",
            value: "ws-1",
            label: "Research",
            children: [{ key: "ws-1-p-1", value: "ws-1-p-1", label: "Survey analysis" }],
          },
        ]}
      />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "survey" } });
    fireEvent.click(checkbox("Survey analysis"));
    expect(last(onChange)).toEqual(["ws-1-p-1"]);
  });
});

describe("TreeSelect single selection with flat search", () => {
  it("lists only leaves, so a parent cannot be picked", () => {
    render(<TreeSelect nodes={makeNodes()} ariaLabel="Projects" selection="single" searchable searchResults="flat" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "re" } });
    expect(screen.queryByRole("treeitem", { name: "Research" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Select Vendor review" })).toBeInTheDocument();
  });
});

describe("TreeSelect lazy children", () => {
  it("loads a node once while its load is pending and keeps the loading row until it settles", async () => {
    const resolvers: (() => void)[] = [];
    const onExpand = mock(() => new Promise<void>((resolve) => resolvers.push(resolve)));
    render(<TreeSelect nodes={lazyNodes()} ariaLabel="Projects" onExpand={onExpand} />);
    await act(async () => fireEvent.click(expander()));
    await act(async () => fireEvent.click(expander()));
    await act(async () => fireEvent.click(expander()));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("tree-select-node-loading")).toBeInTheDocument();
    await act(async () => resolvers[0]());
    expect(screen.queryByTestId("tree-select-node-loading")).toBeNull();
  });

  it("contains a failed load and lets the node load again", async () => {
    let fail = true;
    const onExpand = mock(async () => {
      if (fail) throw new Error("boom");
    });
    render(<TreeSelect nodes={lazyNodes()} ariaLabel="Projects" onExpand={onExpand} />);
    await act(async () => fireEvent.click(expander()));
    expect(screen.queryByTestId("tree-select-node-loading")).toBeNull();
    fail = false;
    await act(async () => fireEvent.click(expander()));
    await act(async () => fireEvent.click(expander()));
    expect(onExpand).toHaveBeenCalledTimes(2);
  });

  it("loads the children of a lazy node expanded during a search", async () => {
    const onExpand = mock(async () => {});
    render(<TreeSelect nodes={lazyNodes()} ariaLabel="Projects" searchable onExpand={onExpand} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "la" } });
    await act(async () => fireEvent.click(expander()));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it("draws no loading row for a caller that owns the rows and passes no onExpand", () => {
    render(
      <TreeSelect
        nodes={[{ key: "ws", value: "ws", label: "Lazy", isLeaf: false, loading: true }]}
        ariaLabel="Projects"
        expandedKeys={["ws"]}
        onToggleExpand={() => {}}
        onToggleSelect={() => {}}
      />,
    );
    expect(screen.queryByTestId("tree-select-node-loading")).toBeNull();
  });
});

describe("TreeSelect search expansion", () => {
  it("keeps a group the user collapsed when the caller passes a new nodes array", () => {
    function Unmemoised() {
      const [values, setValues] = useState<string[]>([]);
      return (
        <TreeSelect nodes={makeNodes()} ariaLabel="Projects" searchable selectedValues={values} onChange={setValues} />
      );
    }
    render(<Unmemoised />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "e" } });
    expect(row("Operations")).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getAllByRole("button", { name: "Collapse" })[1]);
    expect(row("Operations")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(checkbox("Survey analysis"));
    expect(row("Operations")).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the matches open when the search is cleared", () => {
    render(<TreeSelect nodes={makeNodes()} ariaLabel="Projects" searchable />);
    const search = screen.getByRole("textbox");
    fireEvent.change(search, { target: { value: "vendor" } });
    expect(row("Operations")).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(search, { target: { value: "" } });
    expect(row("Operations")).toHaveAttribute("aria-expanded", "true");
    expect(row("Research")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("TreeSelect tab stop", () => {
  it("keeps one tab stop when the first visible row of a long list is a footer row", async () => {
    const nodes: TreeSelectNode[] = [
      {
        key: "big",
        value: "big",
        label: "Big",
        footer: <button type="button">Load more</button>,
        children: Array.from({ length: 30 }, (_, i) => ({ key: `c${i}`, value: `c${i}`, label: `Child ${i}` })),
      },
      ...Array.from({ length: 30 }, (_, i) => ({ key: `r${i}`, value: `r${i}`, label: `Root ${i}` })),
    ];
    const { container } = render(<TreeSelect nodes={nodes} ariaLabel="Projects" defaultExpandedKeys={["big"]} />);
    const scroller = container.querySelector('[role="tree"] > div') as HTMLElement;
    Object.defineProperty(scroller, "clientHeight", { value: 384 });
    Object.defineProperty(scroller, "scrollHeight", { value: 62 * 32 });
    await act(async () => {
      scroller.scrollTop = 31 * 32;
      fireEvent.scroll(scroller);
    });
    expect(screen.getByTestId("tree-select-node-footer")).toBeInTheDocument();
    expect(container.querySelectorAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
  });
});

describe("TreeSelect dropdown focus", () => {
  it("moves focus into the list when it opens without a search field, and back to the trigger on a single pick", async () => {
    render(<TreeSelect nodes={makeNodes()[1].children!} display="dropdown" selection="single" placeholder="Project" />);
    const trigger = screen.getByRole("button", { name: /Project/ });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(document.activeElement).toBe(row("Vendor review"));
    fireEvent.click(screen.getByRole("radio", { name: "Select Vendor review" }));
    expect(document.activeElement).toBe(trigger);
  });
});

describe("TreeSelect review fixes", () => {
  it("shows a caller-owned selection as given, without cascading to children", () => {
    render(
      <TreeSelect
        nodes={makeNodes()}
        ariaLabel="Projects"
        expandedKeys={["ws-1"]}
        selectedValues={["ws-1"]}
        onToggleExpand={() => {}}
        onToggleSelect={() => {}}
      />,
    );
    expect(row("Research")).toHaveAttribute("aria-checked", "true");
    expect(row("Survey analysis")).toHaveAttribute("aria-checked", "false");
    expect(checkbox("Survey analysis").checked).toBe(false);
  });

  it("does not select a disabled parent when its enabled children are all selected", () => {
    const onChange = mock();
    render(
      <TreeSelect
        ariaLabel="Projects"
        defaultExpandedKeys={["p"]}
        onChange={onChange}
        nodes={[
          {
            key: "p",
            value: "p",
            label: "Locked parent",
            disabled: true,
            children: [{ key: "c", value: "c", label: "Open child" }],
          },
        ]}
      />,
    );
    fireEvent.click(checkbox("Open child"));
    expect(last(onChange)).toEqual(["c"]);
    expect(row("Locked parent")).not.toHaveAttribute("aria-checked", "true");
  });

  it("shows the All badge in the trigger when parents alone stand for the whole tree", () => {
    render(
      <TreeSelect
        display="dropdown"
        allLabel="All workspaces"
        nodes={makeNodes()}
        selectedValues={["ws-1", "ws-2"]}
        onChange={() => {}}
      />,
    );
    expect(screen.getAllByTestId("tree-select-tag").map((tag) => tag.textContent)).toEqual(["All workspaces"]);
  });

  it("hides the All row while a server search narrows the tree", () => {
    render(
      <TreeSelect
        searchable
        searchMode="server"
        ariaLabel="Projects"
        allLabel="All"
        nodes={makeNodes()}
        onChange={() => {}}
      />,
    );
    expect(screen.queryByRole("treeitem", { name: "All" })).not.toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "survey" } });
    expect(screen.queryByRole("treeitem", { name: "All" })).toBeNull();
  });
  it("unchecks a child under a selected disabled parent", () => {
    const onChange = mock();
    render(
      <TreeSelect
        ariaLabel="Projects"
        defaultExpandedKeys={["p"]}
        defaultSelectedValues={["p"]}
        onChange={onChange}
        nodes={[
          {
            key: "p",
            value: "p",
            label: "Locked parent",
            disabled: true,
            children: [
              { key: "c1", value: "c1", label: "One" },
              { key: "c2", value: "c2", label: "Two" },
            ],
          },
        ]}
      />,
    );
    fireEvent.click(checkbox("One"));
    expect(last(onChange)).toEqual(["c2"]);
    expect(row("One")).toHaveAttribute("aria-checked", "false");
  });

  it("does not infer the All badge from parents when the caller owns the selection", () => {
    render(
      <TreeSelect
        display="dropdown"
        allLabel="All workspaces"
        nodes={makeNodes()}
        selectedValues={["ws-1", "ws-2"]}
        onToggleSelect={() => {}}
      />,
    );
    expect(screen.getAllByTestId("tree-select-tag").map((tag) => tag.textContent)).toEqual(["Research", "Operations"]);
  });
});

describe("TreeSelect dropdown placement", () => {
  it("moves its menu after the trigger when the menu mounted before it, so the anchor holds", async () => {
    render(
      <TreeSelect
        nodes={makeNodes()}
        display="dropdown"
        placeholder="Pick"
        triggerProps={{ "data-testid": "trigger" }}
      />,
    );
    const trigger = screen.getByTestId("trigger");
    const menu = Array.from(document.body.querySelectorAll("[data-ds-dropdown]")).pop() as HTMLElement;
    document.body.insertBefore(menu, document.body.firstChild);

    fireEvent.click(trigger);
    await screen.findByRole("tree");

    expect(trigger.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("TreeSelect trigger", () => {
  const typed = (): TreeSelectNode[] => [
    {
      key: "1",
      value: "1",
      label: "Research",
      type: "workspace",
      color: "#336699",
      children: [{ key: "1-2", value: "1-2", label: "Survey analysis", type: "project" }],
    },
  ];

  it("shows the node icon in each tag", () => {
    render(<TreeSelect nodes={typed()} display="dropdown" selectedValues={["1", "1-2"]} preventAutoChildSelection />);
    const [workspace, project] = screen.getAllByTestId("tree-select-tag");
    expect(workspace.querySelector('[data-testid="tree-select-workspace-icon"]')).not.toBeNull();
    expect(project.querySelector('[data-testid="tree-select-project-icon"]')).not.toBeNull();
  });

  it("marks the trigger invalid", () => {
    const { rerender } = render(
      <TreeSelect nodes={typed()} display="dropdown" invalid triggerProps={{ "data-testid": "trigger" }} />,
    );
    expect(screen.getByTestId("trigger")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByTestId("trigger").className).toContain("multi-tree-select__input_invalid");
    rerender(<TreeSelect nodes={typed()} display="dropdown" triggerProps={{ "data-testid": "trigger" }} />);
    expect(screen.getByTestId("trigger")).not.toHaveAttribute("aria-invalid");
  });
});
