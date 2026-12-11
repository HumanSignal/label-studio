import type { TreeSelectCheckState, TreeSelectNode } from "./tree-rows";

/** How a list of records maps to tree nodes. Same shape as the MultiTreeSelect schema. */
export type TreeSelectSchema = {
  id: string;
  label: string;
  searchBy?: string[];
  /** A key holding children of the same shape, or one schema per children key. */
  children?: string | Record<string, TreeSelectSchema>;
};

export const TREE_PATH_DELIMITER = "-";

type AnyRecord = Record<string, any>;

/**
 * Tree nodes from plain records. A node's key and value are its path (`1-101`), the ids MultiTreeSelect emits, so a
 * consumer moving to TreeSelect keeps its selected values. The records are not changed.
 */
export function treeNodesFromSchema<T extends AnyRecord>(
  data: T[],
  schema: TreeSelectSchema,
  options: { hiddenNodeFilter?: (record: T) => boolean } = {},
): TreeSelectNode[] {
  const build = (records: AnyRecord[], nodeSchema: TreeSelectSchema, parentPath: string): TreeSelectNode[] =>
    records.map((record) => {
      const path = parentPath
        ? `${parentPath}${TREE_PATH_DELIMITER}${record[nodeSchema.id]}`
        : String(record[nodeSchema.id]);
      const label = record[nodeSchema.label];
      const children: TreeSelectNode[] = [];
      if (typeof nodeSchema.children === "string") {
        children.push(...build(record[nodeSchema.children] ?? [], nodeSchema, path));
      } else if (nodeSchema.children) {
        for (const [key, childSchema] of Object.entries(nodeSchema.children)) {
          children.push(...build(record[key] ?? [], childSchema, path));
        }
      }
      return {
        key: path,
        value: path,
        label,
        searchBy: nodeSchema.searchBy?.map((key) => String(record[key] ?? "")) ?? [String(label ?? "")],
        isLeaf: children.length === 0,
        ...(children.length ? { children } : {}),
      };
    });

  const roots = options.hiddenNodeFilter ? data.filter((record) => !options.hiddenNodeFilter?.(record)) : data;
  return build(roots, schema, "");
}

export function textOfNode(node: TreeSelectNode): string {
  return node.ariaLabel ?? (typeof node.label === "string" ? node.label : node.value);
}

function walk(nodes: TreeSelectNode[], visit: (node: TreeSelectNode, ancestors: TreeSelectNode[]) => void) {
  const step = (list: TreeSelectNode[], ancestors: TreeSelectNode[]) => {
    for (const node of list) {
      visit(node, ancestors);
      if (node.children?.length) step(node.children, [...ancestors, node]);
    }
  };
  step(nodes, []);
}

/** Every value a user can select, in tree order. */
export function selectableValues(nodes: TreeSelectNode[]): string[] {
  const values: string[] = [];
  walk(nodes, (node) => {
    if (!node.disabled) values.push(node.value);
  });
  return values;
}

function enabledSubtreeValues(node: TreeSelectNode): string[] {
  const values: string[] = [];
  walk(node.children ?? [], (child) => {
    if (!child.disabled) values.push(child.value);
  });
  return values;
}

/** The selection with the enabled descendants of every selected parent added: a selected parent stands for them. */
export function withDescendants(nodes: TreeSelectNode[], selected: readonly string[]): string[] {
  const result = new Set(selected);
  walk(nodes, (node) => {
    if (!node.children?.length || !result.has(node.value)) return;
    for (const child of node.children) {
      if (!child.disabled) result.add(child.value);
    }
  });
  return result.size === selected.length ? (selected as string[]) : Array.from(result);
}

/**
 * The selection after a click on `node`. With `cascade` a parent brings its descendants and is itself selected exactly
 * when all of its children are. With `partialTree` the nodes are a subset of the real tree (a server search), so a
 * parent is never selected from its children. With `single` one value is kept, and picking it again clears it.
 */
export function toggleTreeValue(
  nodes: TreeSelectNode[],
  selected: readonly string[],
  node: TreeSelectNode,
  {
    cascade = false,
    single = false,
    partialTree = false,
  }: { cascade?: boolean; single?: boolean; partialTree?: boolean },
): string[] {
  if (single) return selected.length === 1 && selected[0] === node.value ? [] : [node.value];

  const next = new Set(selected);
  const selecting = !next.has(node.value);
  if (selecting) next.add(node.value);
  else next.delete(node.value);
  if (!cascade) return Array.from(next);

  for (const value of enabledSubtreeValues(node)) {
    if (selecting) next.add(value);
    else next.delete(value);
  }

  let ancestors: TreeSelectNode[] = [];
  walk(nodes, (candidate, path) => {
    if (candidate.key === node.key) ancestors = path;
  });
  for (const ancestor of [...ancestors].reverse()) {
    if (partialTree) {
      if (!selecting) next.delete(ancestor.value);
      continue;
    }
    if (ancestor.disabled) {
      if (!selecting) next.delete(ancestor.value);
      continue;
    }
    const children = (ancestor.children ?? []).filter((child) => !child.disabled);
    if (children.length && children.every((child) => next.has(child.value))) next.add(ancestor.value);
    else next.delete(ancestor.value);
  }
  return Array.from(next);
}

/** The checkbox state of every node. With `cascade`, a parent with some selected descendants is indeterminate. */
export function deriveCheckStates(
  nodes: TreeSelectNode[],
  selected: ReadonlySet<string>,
  cascade: boolean,
): Map<string, TreeSelectCheckState> {
  const states = new Map<string, TreeSelectCheckState>();
  const visit = (node: TreeSelectNode): boolean => {
    let someBelow = false;
    for (const child of node.children ?? []) {
      if (visit(child)) someBelow = true;
    }
    const checked = selected.has(node.value);
    states.set(node.key, checked ? "checked" : cascade && someBelow ? "indeterminate" : "unchecked");
    return checked || someBelow;
  };
  nodes.forEach(visit);
  return states;
}

/** The selected nodes a trigger shows, in selection order. With `cascade`, a selected parent stands for its children. */
export function visibleSelection(
  nodes: TreeSelectNode[],
  selected: readonly string[],
  cascade: boolean,
): TreeSelectNode[] {
  const byValue = new Map<string, { node: TreeSelectNode; ancestors: TreeSelectNode[] }>();
  walk(nodes, (node, ancestors) => {
    byValue.set(node.value, { node, ancestors });
  });
  const chosen = new Set(selected);
  const result: TreeSelectNode[] = [];
  for (const value of selected) {
    const entry = byValue.get(value);
    if (!entry) continue;
    if (cascade && entry.ancestors.some((ancestor) => chosen.has(ancestor.value))) continue;
    result.push(entry.node);
  }
  return result;
}

export type TreeSearchFilter = (node: TreeSelectNode, query: string) => boolean;

const defaultSearchFilter: TreeSearchFilter = (node, query) =>
  (node.searchBy ?? [textOfNode(node)]).some((text) => text.toLowerCase().includes(query));

/**
 * The tree narrowed to a query: a node stays when it matches or holds a match. Ancestors of a match are expanded; a
 * matching parent keeps all of its children, collapsed.
 */
export function filterTree(
  nodes: TreeSelectNode[],
  query: string,
  filter: TreeSearchFilter = defaultSearchFilter,
): { nodes: TreeSelectNode[]; expandedKeys: string[] } {
  const needle = query.trim().toLowerCase();
  const expandedKeys: string[] = [];
  const narrow = (list: TreeSelectNode[]): TreeSelectNode[] => {
    const kept: TreeSelectNode[] = [];
    for (const node of list) {
      const children = narrow(node.children ?? []);
      if (children.length) {
        expandedKeys.push(node.key);
        kept.push({ ...node, children });
      } else if (filter(node, needle)) {
        kept.push(node);
      }
    }
    return kept;
  };
  const result = narrow(nodes);
  return { nodes: result, expandedKeys: expandedKeys.reverse() };
}

/** Every match of a query as a flat list, each with the labels of its ancestors. */
export function flatMatches(
  nodes: TreeSelectNode[],
  query: string,
  filter: TreeSearchFilter = defaultSearchFilter,
): { node: TreeSelectNode; path: string[] }[] {
  const needle = query.trim().toLowerCase();
  const matches: { node: TreeSelectNode; path: string[] }[] = [];
  walk(nodes, (node, ancestors) => {
    if (filter(node, needle)) matches.push({ node, path: ancestors.map(textOfNode) });
  });
  return matches;
}

export function findNode(nodes: TreeSelectNode[], key: string): TreeSelectNode | undefined {
  let found: TreeSelectNode | undefined;
  walk(nodes, (node) => {
    if (node.key === key) found = node;
  });
  return found;
}
