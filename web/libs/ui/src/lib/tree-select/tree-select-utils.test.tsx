import { describe, expect, it } from "bun:test";
import type { TreeSelectNode } from "./tree-rows";
import {
  deriveCheckStates,
  filterTree,
  flatMatches,
  selectableValues,
  toggleTreeValue,
  treeNodesFromSchema,
  visibleSelection,
} from "./tree-select-utils";

const tree: TreeSelectNode[] = [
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
  { key: "ws-3", value: "ws-3", label: "Archive", disabled: true },
];

describe("toggleTreeValue", () => {
  it("selects a parent together with its descendants", () => {
    expect(toggleTreeValue(tree, [], tree[0], { cascade: true }).sort()).toEqual(["ws-1", "ws-1-p-1", "ws-1-p-2"]);
  });

  it("adds the parent once every child is selected and drops it when one leaves", () => {
    const one = toggleTreeValue(tree, [], tree[0].children![0], { cascade: true });
    expect(one).toEqual(["ws-1-p-1"]);
    const both = toggleTreeValue(tree, one, tree[0].children![1], { cascade: true });
    expect(both.sort()).toEqual(["ws-1", "ws-1-p-1", "ws-1-p-2"]);
    expect(toggleTreeValue(tree, both, tree[0].children![0], { cascade: true })).toEqual(["ws-1-p-2"]);
  });

  it("keeps parent and children independent without cascade", () => {
    expect(toggleTreeValue(tree, [], tree[0], { cascade: false })).toEqual(["ws-1"]);
    expect(toggleTreeValue(tree, ["ws-1"], tree[0].children![0], { cascade: false })).toEqual(["ws-1", "ws-1-p-1"]);
  });

  it("keeps one value in single selection and clears it when picked again", () => {
    expect(toggleTreeValue(tree, ["ws-1-p-1"], tree[1].children![0], { single: true })).toEqual(["ws-2-p-3"]);
    expect(toggleTreeValue(tree, ["ws-2-p-3"], tree[1].children![0], { single: true })).toEqual([]);
  });

  it("leaves disabled descendants out of a cascade", () => {
    const nodes: TreeSelectNode[] = [
      {
        key: "a",
        value: "a",
        label: "A",
        children: [
          { key: "a-1", value: "a-1", label: "One", disabled: true },
          { key: "a-2", value: "a-2", label: "Two" },
        ],
      },
    ];
    expect(toggleTreeValue(nodes, [], nodes[0], { cascade: true }).sort()).toEqual(["a", "a-2"]);
  });
});

describe("deriveCheckStates", () => {
  it("marks a parent with some selected descendants as indeterminate", () => {
    const states = deriveCheckStates(tree, new Set(["ws-1-p-1"]), true);
    expect(states.get("ws-1")).toBe("indeterminate");
    expect(states.get("ws-1-p-1")).toBe("checked");
    expect(states.get("ws-2")).toBe("unchecked");
  });

  it("does not derive parent state without cascade", () => {
    expect(deriveCheckStates(tree, new Set(["ws-1-p-1"]), false).get("ws-1")).toBe("unchecked");
  });
});

describe("selection helpers", () => {
  it("lists every value that can be selected", () => {
    expect(selectableValues(tree)).toEqual(["ws-1", "ws-1-p-1", "ws-1-p-2", "ws-2", "ws-2-p-3"]);
  });

  it("hides children of a selected parent in the trigger, in selection order", () => {
    expect(visibleSelection(tree, ["ws-2-p-3", "ws-1-p-1", "ws-1", "ws-1-p-2"], true).map((n) => n.key)).toEqual([
      "ws-2-p-3",
      "ws-1",
    ]);
    expect(visibleSelection(tree, ["ws-1-p-1", "ws-1"], false).map((n) => n.key)).toEqual(["ws-1-p-1", "ws-1"]);
  });
});

describe("search", () => {
  it("keeps the ancestors of a match and expands them", () => {
    const result = filterTree(tree, "vendor");
    expect(result.nodes.map((n) => n.key)).toEqual(["ws-2"]);
    expect(result.nodes[0].children?.map((n) => n.key)).toEqual(["ws-2-p-3"]);
    expect(result.expandedKeys).toEqual(["ws-2"]);
  });

  it("keeps the children of a matching parent collapsed", () => {
    const result = filterTree(tree, "research");
    expect(result.nodes[0].children?.length).toBe(2);
    expect(result.expandedKeys).toEqual([]);
  });

  it("matches searchBy and a custom filter", () => {
    const nodes: TreeSelectNode[] = [{ key: "a", value: "a", label: <b>Alpha</b>, searchBy: ["first letter"] }];
    expect(filterTree(nodes, "letter").nodes).toHaveLength(1);
    expect(filterTree(nodes, "zzz", (node) => node.key === "a").nodes).toHaveLength(1);
  });

  it("returns flat matches with the path of each", () => {
    const matches = flatMatches(tree, "vi");
    expect(matches.map((m) => [m.node.key, m.path])).toEqual([
      ["ws-1-p-2", ["Research"]],
      ["ws-2-p-3", ["Operations"]],
    ]);
  });
});

describe("treeNodesFromSchema", () => {
  const data = [
    {
      id: 1,
      title: "Product",
      projects: [
        { id: 101, title: "Onboarding" },
        { id: 102, title: "Billing" },
      ],
    },
    { id: 2, title: "Empty", projects: [] },
  ];
  const schema = { id: "id", label: "title", children: { projects: { id: "id", label: "title" } } };

  it("builds path ids the way MultiTreeSelect does, without touching the data", () => {
    const nodes = treeNodesFromSchema(data, schema);
    expect(nodes.map((n) => n.key)).toEqual(["1", "2"]);
    expect(nodes[0].children?.map((n) => [n.key, n.value, n.label])).toEqual([
      ["1-101", "1-101", "Onboarding"],
      ["1-102", "1-102", "Billing"],
    ]);
    expect(nodes[1].isLeaf).toBe(true);
    expect(data[0].id).toBe(1);
  });

  it("reuses the schema for a string children key and applies the root filter", () => {
    const nested = [
      { key: "a", name: "A", items: [{ key: "b", name: "B", items: [] }] },
      { key: "x", name: "X", items: [] },
    ];
    const nodes = treeNodesFromSchema(
      nested,
      { id: "key", label: "name", children: "items" },
      { hiddenNodeFilter: (n) => n.key === "x" },
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0].children?.[0].key).toBe("a-b");
  });

  it("takes searchBy from the schema", () => {
    const nodes = treeNodesFromSchema([{ id: 1, title: "T", email: "t@x.io" }], {
      id: "id",
      label: "title",
      searchBy: ["title", "email"],
    });
    expect(nodes[0].searchBy).toEqual(["T", "t@x.io"]);
  });
});
