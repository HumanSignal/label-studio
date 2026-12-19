import { Fragment, memo, useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FixedSizeList as List, type ListChildComponentProps, type ListOnItemsRenderedProps } from "react-window";

import { CaretRightIcon, IconClosedBook, IconEmptyFolder } from "@humansignal/icons";

import { Button } from "../button/button";
import { Checkbox } from "../checkbox/checkbox";
import { Spinner } from "../spinner/spinner";
import { cn } from "../../utils/utils";

export type TreeSelectCheckState = "checked" | "unchecked" | "indeterminate";

/** What a click on a row does: check any number of rows, pick one, or nothing (a read-only tree). */
export type TreeSelectSelection = "multiple" | "single" | "none";

export type TreeSelectNodeState = {
  selected: boolean;
  expanded: boolean;
  checkState: TreeSelectCheckState;
  disabled: boolean;
  depth: number;
};

export type TreeSelectScroll = { scrollTop: number; scrollHeight: number; clientHeight: number };

export type TreeSelectNode = {
  label: ReactNode;
  /** Render a mounted row label with its current state, without rebuilding the node tree. */
  renderLabel?: (state: { selected: boolean; expanded: boolean }) => ReactNode;
  value: string;
  key: string;
  /** Plain text name when the visible label contains markup. */
  ariaLabel?: string;
  testId?: string;
  isLeaf?: boolean;
  children?: TreeSelectNode[];
  disabled?: boolean;
  loading?: boolean;
  /** When set, checkbox reflects hierarchy instead of membership in `selectedValues` alone. */
  checkState?: TreeSelectCheckState;
  /** Optional control after the label (e.g. row actions). Clicks should stop propagation when needed. */
  rowSuffix?: ReactNode;
  /**
   * When false, `label` is not wrapped in a button (use for embedded inputs or custom controls).
   * Checkbox column is unchanged; expand chevron still applies when applicable.
   */
  labelIsInteractive?: boolean;
  /**
   * When true with an expandable row, label click toggles expand/collapse instead of selection.
   * Checkbox remains controlled by `disabled` / selection handlers separately (e.g. leafs-only parents).
   */
  expandLabelTogglesExpand?: boolean;
  /** Typed nodes draw their icon on their own: a workspace its folder in `color`, a project the notebook. */
  type?: "workspace" | "project";
  /** The workspace colour, for `type: "workspace"`. */
  color?: string;
  /** Replaces the icon of `type`, or gives one to an untyped node. */
  icon?: ReactNode;
  /** A second line under the label, such as the path of a search match. Pass `rowHeight` to fit it. */
  description?: ReactNode;
  /** A row after this node's children while it is expanded, such as "Load more projects". */
  footer?: ReactNode;
  /** The texts a client search matches. Defaults to the label. */
  searchBy?: string[];
};

export type TreeRowsProps = {
  nodes: TreeSelectNode[];
  expandedKeys: string[];
  selectedValues: string[];
  /** Resolve dynamic state only for mounted rows (and keyboard activation). */
  getNodeState?: (node: TreeSelectNode) => { checkState?: TreeSelectCheckState; disabled?: boolean };
  loadingKeys?: ReadonlySet<string>;
  onToggleExpand: (node: TreeSelectNode) => void | Promise<void>;
  onToggleSelect: (node: TreeSelectNode) => void;
  className?: string;
  /** A named tree enables tree semantics and roving keyboard navigation. */
  ariaLabel?: string;
  ariaLabelledBy?: string;
  required?: boolean;
  /** Only sets `aria-multiselectable`. Use `selection` to change what a row does. */
  multiple?: boolean;
  /** Default `multiple`. `single` draws a radio on leaf rows; `none` draws no control and selects nothing. */
  selection?: TreeSelectSelection;
  /** With `selection="multiple"`, false drops the checkbox column: the row is toggled by its label or its own cells. */
  rowCheckbox?: boolean;
  /** Draws the row content in place of the label: icons, badges, counts, trailing cells. */
  renderNode?: (node: TreeSelectNode, state: TreeSelectNodeState) => ReactNode;
  /** Pixels a level is indented by. Default 10. */
  indent?: number;
  /** Pixels per row. Default 32; raise it when rows carry a `description`. */
  rowHeight?: number;
  /** Pixels the list grows to before it scrolls. Default 384. */
  listMaxHeight?: number;
  /** Called while the list scrolls, to page the top level. */
  onListScroll?: (scroll: TreeSelectScroll) => void;
  /** Shown when there are no rows. */
  emptyState?: ReactNode;
  /** Draw a spinner row under an expanded node while its children load. Off for callers that own the rows. */
  showLoadingRow?: boolean;
};

type FlatNode = {
  /** `footer` and `loading` rows belong to `node` and are not tree items. */
  kind: "node" | "footer" | "loading";
  node: TreeSelectNode;
  depth: number;
  parentKey?: string;
  position: number;
  siblingCount: number;
};

type TreeNavigation = {
  accessible: boolean;
  focusedKey: string | undefined;
  registerRow: (key: string, element: HTMLDivElement | null) => void;
  onRowFocus: (key: string) => void;
  onRowKeyDown: (event: KeyboardEvent<HTMLDivElement>, node: TreeSelectNode) => void;
};

type EngineOnly =
  | "nodes"
  | "className"
  | "expandedKeys"
  | "selectedValues"
  | "listMaxHeight"
  | "onListScroll"
  | "emptyState";

type RowData = Omit<TreeRowsProps, EngineOnly> & {
  rows: FlatNode[];
  expandedSet: ReadonlySet<string>;
  selectedSet: ReadonlySet<string>;
} & TreeNavigation;

export type TreeSelectItemProps = Omit<TreeRowsProps, EngineOnly> & {
  node: TreeSelectNode;
  depth: number;
  expandedSet: ReadonlySet<string>;
  selectedSet: ReadonlySet<string>;
  position: number;
  siblingCount: number;
  focused: boolean;
} & Omit<TreeNavigation, "focusedKey" | "onRowFocus" | "onRowKeyDown"> &
  Partial<Pick<TreeNavigation, "onRowFocus" | "onRowKeyDown">>;

function ariaLabelForNode(node: TreeSelectNode): string {
  return node.ariaLabel ?? (typeof node.label === "string" ? node.label : node.value);
}

type TreeSelectBranchProps = Omit<
  TreeSelectItemProps,
  "expandedSet" | "loadingKeys" | "selectedSet" | "getNodeState"
> & {
  expanded: boolean;
  loading: boolean;
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
};

/** The icon sits further from the control than from its label, so it reads with the label. */
const NODE_ICON_SPACING = "ml-tight -mr-tighter";

/** A node's icon, in its row and in the tag that shows it picked. */
/** Whether NodeIcon draws anything for this node. */
export const hasNodeIcon = (node: TreeSelectNode) =>
  node.icon != null || node.type === "workspace" || node.type === "project";

export function NodeIcon({ node, spacing = NODE_ICON_SPACING }: { node: TreeSelectNode; spacing?: string }) {
  if (node.icon != null) return <span className={cn("flex shrink-0 items-center", spacing)}>{node.icon}</span>;
  // The product's own workspace folder and project book, kept as custom icons: tinted fill, 1.5 stroke.
  if (node.type === "workspace" || node.type === "project") {
    const Icon = node.type === "workspace" ? IconEmptyFolder : IconClosedBook;
    const color = node.color ?? "var(--color-accent-sand-base)";
    return (
      <Icon
        width={16}
        height={16}
        aria-hidden
        data-testid={`tree-select-${node.type}-icon`}
        color={node.color ?? "var(--color-accent-sand-subtlest)"}
        stroke={color}
        fillOpacity={0.3}
        className={cn("shrink-0 [&_path]:[stroke-width:1.5]", spacing)}
      />
    );
  }
  return null;
}

function TreeSelectBranch({
  node,
  depth,
  expanded,
  loading,
  checked,
  indeterminate,
  disabled,
  onToggleExpand,
  onToggleSelect,
  accessible,
  focused,
  position,
  siblingCount,
  registerRow,
  onRowFocus,
  onRowKeyDown,
  selection = "multiple",
  rowCheckbox = true,
  renderNode,
  indent = DEFAULT_INDENT,
  rowHeight = ROW_HEIGHT,
}: TreeSelectBranchProps) {
  const key = String(node.key);
  const hasChildren = !!node.children?.length;
  const showExpand = hasChildren || node.isLeaf === false;
  const readOnly = selection === "none";
  /** In single selection only leaves are picked; a parent row opens and closes. */
  const selectable = !readOnly && !(selection === "single" && showExpand);
  const expandLabelTogglesExpand = !!node.expandLabelTogglesExpand || (!selectable && showExpand);
  const labelInteractive = node.labelIsInteractive !== false && (selectable || showExpand);
  const content = renderNode
    ? renderNode(node, {
        selected: checked,
        expanded,
        checkState: indeterminate ? "indeterminate" : checked ? "checked" : "unchecked",
        disabled,
        depth,
      })
    : node.renderLabel
      ? node.renderLabel({ selected: checked, expanded })
      : node.label;
  const labelContent =
    node.description != null ? (
      <span className="flex min-w-0 flex-col">
        <span className="min-w-0 truncate">{content}</span>
        <span className="min-w-0 truncate text-body-smaller text-neutral-content-subtler">{node.description}</span>
      </span>
    ) : (
      content
    );
  /**
   * Hover when the row is still interactable: selectable, expandable (chevron / expand-only parents),
   * or label expands in leafs-only mode. Fully locked leaf rows (e.g. max usage) get no hover.
   * Match Select/ColumnPicker options: `hover:bg-primary-emphasis-subtle` on the interactive surface.
   */
  const rowShowsHover = (selectable && !disabled) || showExpand;

  const handleExpandClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      await onToggleExpand(node);
    },
    [node, onToggleExpand],
  );

  const handleSelect = useCallback(
    (e: React.SyntheticEvent) => {
      e.stopPropagation();
      if (disabled || !selectable) return;
      onToggleSelect(node);
    },
    [disabled, node, onToggleSelect, selectable],
  );

  return (
    <div
      ref={accessible ? (element) => registerRow(key, element) : undefined}
      role={accessible ? "treeitem" : undefined}
      aria-label={accessible ? ariaLabelForNode(node) : undefined}
      aria-level={accessible ? depth + 1 : undefined}
      aria-posinset={accessible ? position : undefined}
      aria-setsize={accessible ? siblingCount : undefined}
      aria-expanded={accessible && showExpand ? expanded : undefined}
      aria-checked={accessible && selectable ? (indeterminate ? "mixed" : checked) : undefined}
      aria-disabled={accessible ? disabled && !showExpand : undefined}
      tabIndex={accessible ? (focused ? 0 : -1) : undefined}
      data-testid={node.testId}
      data-key={key}
      onFocus={accessible ? () => onRowFocus?.(key) : undefined}
      onKeyDown={accessible ? (event) => onRowKeyDown?.(event, node) : undefined}
      className={cn(
        "group min-w-0 w-full max-w-full overflow-hidden rounded-smallest transition-colors duration-150 ease-out",
        accessible &&
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-focus",
        rowShowsHover && "hover:bg-primary-emphasis-subtle",
      )}
    >
      <div
        className={cn(
          "flex w-full max-w-full min-w-0 items-center gap-tighter py-0 pr-tight",
          rowHeight === ROW_HEIGHT && "h-8",
        )}
        style={{ paddingLeft: depth * indent + 2, height: rowHeight === ROW_HEIGHT ? undefined : rowHeight }}
      >
        {showExpand ? (
          <Button
            type="button"
            variant="neutral"
            look="ghost"
            size="smaller"
            align="center"
            className={cn(
              "size-5 shrink-0 !min-h-5 !min-w-5 rounded-smallest border-0 !p-0 shadow-none",
              "text-neutral-content-subtle hover:bg-primary-emphasis-subtle",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-focus",
              "[&>span]:!min-h-0 [&>span]:min-w-0 [&>span]:!flex-1 [&>span]:!justify-center [&>span]:!p-0 [&>span]:!px-0",
            )}
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse" : "Expand"}
            onClick={handleExpandClick}
            tabIndex={accessible ? -1 : undefined}
          >
            {loading ? (
              <Spinner size="small" />
            ) : (
              <CaretRightIcon
                size={14}
                weight="bold"
                aria-hidden
                className={`shrink-0 text-neutral-content-subtle transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
              />
            )}
          </Button>
        ) : (
          <span className="w-5 shrink-0" aria-hidden />
        )}
        {selection === "multiple" && rowCheckbox ? (
          <Checkbox
            checked={checked}
            indeterminate={indeterminate}
            disabled={disabled}
            ariaLabel={`Select ${ariaLabelForNode(node)}`}
            onChange={handleSelect}
            className="shrink-0"
            tabIndex={accessible ? -1 : undefined}
          />
        ) : selection === "single" && selectable ? (
          <input
            type="radio"
            checked={checked}
            disabled={disabled}
            aria-label={`Select ${ariaLabelForNode(node)}`}
            onChange={handleSelect}
            onClick={(event) => {
              // A checked radio fires no change: picking the selected row again clears it.
              if (checked) handleSelect(event);
            }}
            className="size-4 shrink-0 cursor-pointer accent-primary-surface disabled:cursor-not-allowed"
            tabIndex={accessible ? -1 : undefined}
          />
        ) : null}
        <NodeIcon node={node} />
        {labelInteractive ? (
          <Button
            type="button"
            data-testid="taxonomy-tree-row-label"
            variant="neutral"
            look="ghost"
            size="small"
            align="left"
            className={cn(
              "htx-taxonomy-node-title min-h-8 min-w-0 flex-1 !h-full rounded-smallest border-0 !shadow-none",
              "text-left font-normal text-body-small leading-tight text-neutral-content",
              "hover:!bg-transparent disabled:opacity-50 disabled:hover:!bg-transparent",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-focus",
              "[&>span]:min-w-0 [&>span]:flex-1 [&>span]:justify-start [&>span]:px-tighter [&>span]:py-0 [&>span]:text-left",
            )}
            disabled={expandLabelTogglesExpand ? false : disabled}
            onClick={expandLabelTogglesExpand && showExpand ? handleExpandClick : handleSelect}
            tabIndex={accessible ? -1 : undefined}
          >
            {labelContent}
          </Button>
        ) : (
          <div
            data-tree-row-action
            data-testid="taxonomy-tree-row-label"
            className={cn(
              "htx-taxonomy-node-title min-w-0 flex-1 text-left text-body-small leading-tight text-neutral-content py-0",
              // A label that is plain text only because its row cannot be picked lines up with the button labels.
              node.labelIsInteractive !== false ? "px-tight" : "px-tighter",
            )}
          >
            {labelContent}
          </div>
        )}
        {node.rowSuffix != null ? (
          <div
            data-tree-row-action
            className="flex shrink-0 items-center self-stretch opacity-0 pointer-events-none transition-opacity duration-150 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {node.rowSuffix}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function areTreeSelectBranchPropsEqual(prev: TreeSelectBranchProps, next: TreeSelectBranchProps): boolean {
  if (prev.accessible !== next.accessible || prev.focused !== next.focused) return false;
  if (prev.position !== next.position || prev.siblingCount !== next.siblingCount) return false;
  if (prev.registerRow !== next.registerRow || prev.onRowFocus !== next.onRowFocus) return false;
  if (prev.onRowKeyDown !== next.onRowKeyDown) return false;
  if (prev.depth !== next.depth) return false;
  if (prev.expanded !== next.expanded || prev.loading !== next.loading) return false;
  if (prev.checked !== next.checked || prev.indeterminate !== next.indeterminate || prev.disabled !== next.disabled)
    return false;
  if (prev.onToggleExpand !== next.onToggleExpand) return false;
  if (prev.onToggleSelect !== next.onToggleSelect) return false;
  if (prev.selection !== next.selection || prev.rowCheckbox !== next.rowCheckbox) return false;
  if (prev.renderNode !== next.renderNode) return false;
  // A row renderer may read any field of the node.
  if (next.renderNode && prev.node !== next.node) return false;
  if (prev.indent !== next.indent || prev.rowHeight !== next.rowHeight) return false;

  const pn = prev.node;
  const nn = next.node;
  if (pn.key !== nn.key || pn.value !== nn.value) return false;
  if (pn.ariaLabel !== nn.ariaLabel || pn.testId !== nn.testId) return false;
  if (pn.checkState !== nn.checkState) return false;
  if (!!pn.disabled !== !!nn.disabled) return false;
  if (!!pn.loading !== !!nn.loading) return false;
  if (pn.labelIsInteractive !== nn.labelIsInteractive) return false;
  if (pn.expandLabelTogglesExpand !== nn.expandLabelTogglesExpand) return false;
  if (pn.isLeaf !== nn.isLeaf) return false;
  if ((pn.children?.length ?? 0) !== (nn.children?.length ?? 0)) return false;
  if (pn.label !== nn.label || pn.renderLabel !== nn.renderLabel) return false;
  if (pn.rowSuffix !== nn.rowSuffix) return false;
  if (pn.icon !== nn.icon || pn.type !== nn.type || pn.color !== nn.color) return false;
  if (pn.description !== nn.description) return false;

  return true;
}

const MemoTreeSelectBranch = memo(TreeSelectBranch, areTreeSelectBranchPropsEqual);

export function TreeSelectItem({ expandedSet, loadingKeys, selectedSet, getNodeState, ...props }: TreeSelectItemProps) {
  const { node } = props;
  const state = getNodeState?.(node);
  const checkState = state?.checkState ?? node.checkState;
  return (
    <MemoTreeSelectBranch
      {...props}
      expanded={expandedSet.has(String(node.key))}
      loading={!!loadingKeys?.has(String(node.key)) || !!node.loading}
      checked={checkState === undefined ? selectedSet.has(node.value) : checkState === "checked"}
      indeterminate={checkState === "indeterminate"}
      disabled={state?.disabled ?? !!node.disabled}
    />
  );
}

/** A row that belongs to a node without being one: its footer, or the wait for its children. */
function TreeSelectExtraRow({ row, indent, rowHeight }: { row: FlatNode; indent: number; rowHeight: number }) {
  return (
    <div
      role="none"
      data-tree-row-action
      data-testid={row.kind === "footer" ? "tree-select-node-footer" : "tree-select-node-loading"}
      className="flex w-full min-w-0 items-center pr-tight text-body-small text-neutral-content-subtle"
      style={{ paddingLeft: row.depth * indent + 2 + 24, height: rowHeight }}
    >
      {row.kind === "footer" ? row.node.footer : <Spinner size="small" label="Loading" showLabel />}
    </div>
  );
}

function renderRow(row: FlatNode, data: RowData) {
  if (row.kind !== "node") {
    return (
      <TreeSelectExtraRow row={row} indent={data.indent ?? DEFAULT_INDENT} rowHeight={data.rowHeight ?? ROW_HEIGHT} />
    );
  }
  return (
    <TreeSelectItem
      node={row.node}
      depth={row.depth}
      expandedSet={data.expandedSet}
      loadingKeys={data.loadingKeys}
      selectedSet={data.selectedSet}
      getNodeState={data.getNodeState}
      onToggleExpand={data.onToggleExpand}
      onToggleSelect={data.onToggleSelect}
      accessible={data.accessible}
      focused={data.focusedKey === String(row.node.key)}
      position={row.position}
      siblingCount={row.siblingCount}
      registerRow={data.registerRow}
      onRowFocus={data.onRowFocus}
      onRowKeyDown={data.onRowKeyDown}
      selection={data.selection}
      rowCheckbox={data.rowCheckbox}
      renderNode={data.renderNode}
      indent={data.indent}
      rowHeight={data.rowHeight}
    />
  );
}

function TreeSelectRow({ index, style, data }: ListChildComponentProps<RowData>) {
  return (
    <div style={{ ...style, width: "100%", maxWidth: "100%", overflow: "hidden" }}>
      {renderRow(data.rows[index], data)}
    </div>
  );
}

const flatRowKey = (row: FlatNode) => (row.kind === "node" ? String(row.node.key) : `${row.node.key}::${row.kind}`);
const rowKey = (index: number, data: RowData) => flatRowKey(data.rows[index]);

/** Must match the rendered row height for react-window. */
const ROW_HEIGHT = 32;
const DEFAULT_INDENT = 10;
const DEFAULT_LIST_MAX_HEIGHT = 384;

export const TreeRows = ({
  nodes,
  expandedKeys,
  loadingKeys,
  selectedValues,
  getNodeState,
  onToggleExpand,
  onToggleSelect,
  className,
  ariaLabel,
  ariaLabelledBy,
  required,
  multiple,
  selection = "multiple",
  rowCheckbox = true,
  renderNode,
  indent = DEFAULT_INDENT,
  rowHeight = ROW_HEIGHT,
  listMaxHeight: listMaxHeightProp,
  onListScroll,
  emptyState,
  showLoadingRow = false,
}: TreeRowsProps) => {
  const listMaxHeight = listMaxHeightProp ?? DEFAULT_LIST_MAX_HEIGHT;
  const maxVisibleRows = Math.max(1, Math.floor(listMaxHeight / rowHeight));
  const accessible = !!(ariaLabel || ariaLabelledBy);
  const [focusedKey, setFocusedKey] = useState<string>();
  const [renderedRange, setRenderedRange] = useState<ListOnItemsRenderedProps>();
  const listRef = useRef<List<RowData>>(null);
  const rowElements = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<string>();
  const expandedSet = useMemo(() => new Set(expandedKeys), [expandedKeys]);
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);
  const rows = useMemo(() => {
    const list: FlatNode[] = [];
    const walk = (treeNodes: TreeSelectNode[], depth: number, parentKey?: string) => {
      treeNodes.forEach((node, index) => {
        const key = String(node.key);
        list.push({ kind: "node", node, depth, parentKey, position: index + 1, siblingCount: treeNodes.length });
        if (!expandedSet.has(key)) return;
        if (node.children?.length) walk(node.children, depth + 1, key);
        else if (showLoadingRow && node.isLeaf === false && (node.loading || loadingKeys?.has(key))) {
          list.push({ kind: "loading", node, depth: depth + 1, parentKey: key, position: 1, siblingCount: 1 });
        }
        if (node.footer != null) {
          list.push({ kind: "footer", node, depth: depth + 1, parentKey: key, position: 1, siblingCount: 1 });
        }
      });
    };

    walk(nodes, 0);
    return list;
  }, [expandedSet, loadingKeys, nodes, showLoadingRow]);
  const rowIndices = useMemo(() => {
    const indices = new Map<string, number>();
    rows.forEach((row, index) => {
      if (row.kind === "node") indices.set(String(row.node.key), index);
    });
    return indices;
  }, [rows]);
  /** The next tree item from `index` in a direction, stepping over footer and loading rows. */
  const stepFrom = useCallback(
    (index: number, delta: 1 | -1) => {
      for (let next = index + delta; next >= 0 && next < rows.length; next += delta) {
        if (rows[next].kind === "node") return next;
      }
      return index;
    },
    [rows],
  );
  const focusedIndex = focusedKey === undefined ? 0 : (rowIndices.get(focusedKey) ?? 0);
  const firstVisibleIndex =
    rows.length > maxVisibleRows &&
    renderedRange &&
    (focusedIndex < renderedRange.overscanStartIndex || focusedIndex > renderedRange.overscanStopIndex)
      ? Math.min(renderedRange.visibleStartIndex, rows.length - 1)
      : focusedIndex;
  // The tab stop is always a tree item: a footer or loading row hands it to the next item.
  const nextItemIndex = rows[firstVisibleIndex]?.kind === "node" ? firstVisibleIndex : stepFrom(firstVisibleIndex, 1);
  const activeIndex = rows[nextItemIndex]?.kind === "node" ? nextItemIndex : stepFrom(nextItemIndex, -1);
  const activeKey = String(rows[activeIndex]?.node.key ?? "");
  const registerRow = useCallback((key: string, element: HTMLDivElement | null) => {
    if (element) {
      rowElements.current.set(key, element);
      if (pendingFocus.current === key) {
        pendingFocus.current = undefined;
        element.focus({ preventScroll: true });
      }
    } else {
      rowElements.current.delete(key);
    }
  }, []);
  const focusRow = useCallback(
    (index: number) => {
      const row = rows[index];
      if (!row) return;
      const key = String(row.node.key);
      pendingFocus.current = key;
      setFocusedKey(key);
      listRef.current?.scrollToItem(index, "smart");
      const element = rowElements.current.get(key);
      if (element) {
        pendingFocus.current = undefined;
        element.focus({ preventScroll: true });
      }
    },
    [rows],
  );
  const handleRowKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, node: TreeSelectNode) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true], [data-tree-row-action]")) return;
      const index = rowIndices.get(String(node.key));
      if (index === undefined) return;
      const row = rows[index];
      const expandable = !!node.children?.length || node.isLeaf === false;
      const expanded = expandedSet.has(String(node.key));
      const toggleExpand = () => {
        // Expanding can switch between plain and virtual rows, replacing the focused DOM element.
        pendingFocus.current = String(node.key);
        void onToggleExpand(node);
      };
      switch (event.key) {
        case "ArrowDown":
          focusRow(stepFrom(index, 1));
          break;
        case "ArrowUp":
          focusRow(stepFrom(index, -1));
          break;
        case "Home":
          focusRow(stepFrom(-1, 1));
          break;
        case "End":
          focusRow(stepFrom(rows.length, -1));
          break;
        case "ArrowRight":
          if (expandable && !expanded) toggleExpand();
          else if (expanded && node.children?.length) focusRow(index + 1);
          break;
        case "ArrowLeft":
          if (expandable && expanded) toggleExpand();
          else if (row.parentKey !== undefined) {
            const parentIndex = rowIndices.get(row.parentKey);
            if (parentIndex !== undefined) focusRow(parentIndex);
          }
          break;
        case "Enter":
        case " ": {
          const selectable = selection !== "none" && !(selection === "single" && expandable);
          if ((node.expandLabelTogglesExpand || !selectable) && expandable) toggleExpand();
          else if (selectable && !(getNodeState?.(node).disabled ?? node.disabled) && node.labelIsInteractive !== false)
            onToggleSelect(node);
          break;
        }
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
    [expandedSet, focusRow, getNodeState, onToggleExpand, onToggleSelect, rowIndices, rows, selection, stepFrom],
  );

  const keyDownRef = useRef(handleRowKeyDown);
  keyDownRef.current = handleRowKeyDown;
  const onRowKeyDown = useCallback<NonNullable<TreeSelectItemProps["onRowKeyDown"]>>(
    (event, node) => keyDownRef.current(event, node),
    [],
  );

  const useVirtualizedList = rows.length > maxVisibleRows;
  const visibleCount = Math.min(rows.length, maxVisibleRows);
  const listHeight = Math.max(rowHeight, visibleCount * rowHeight);
  const rowData = useMemo<RowData>(
    () => ({
      rows,
      expandedSet,
      selectedSet,
      getNodeState,
      loadingKeys,
      onToggleExpand,
      onToggleSelect,
      accessible,
      focusedKey: activeKey,
      registerRow,
      onRowFocus: setFocusedKey,
      onRowKeyDown,
      selection,
      rowCheckbox,
      renderNode,
      indent,
      rowHeight,
    }),
    [
      selection,
      rowCheckbox,
      renderNode,
      indent,
      rowHeight,
      rows,
      expandedSet,
      selectedSet,
      getNodeState,
      loadingKeys,
      onToggleExpand,
      onToggleSelect,
      accessible,
      activeKey,
      registerRow,
      onRowKeyDown,
    ],
  );

  return (
    <div
      role={accessible ? "tree" : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-required={accessible ? required : undefined}
      aria-multiselectable={accessible && selection !== "none" ? (multiple ?? selection === "multiple") : undefined}
      data-selection={selection}
      className={cn(
        "taxonomy-tree min-h-0 min-w-0 w-full max-w-full overflow-x-hidden py-tighter",
        useVirtualizedList ? "overflow-y-hidden" : "overflow-y-auto",
        // The default cap stays a class, so a caller's own max-height class still wins over it.
        listMaxHeightProp === undefined && "max-h-96",
        className,
      )}
      style={listMaxHeightProp === undefined ? undefined : { maxHeight: listMaxHeightProp }}
      onScroll={
        onListScroll && !useVirtualizedList
          ? (event) => {
              const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
              onListScroll({ scrollTop, scrollHeight, clientHeight });
            }
          : undefined
      }
    >
      {rows.length === 0 ? (
        emptyState
      ) : useVirtualizedList ? (
        <List
          ref={listRef}
          itemData={rowData}
          itemKey={rowKey}
          itemCount={rows.length}
          itemSize={rowHeight}
          height={listHeight}
          width="100%"
          overscanCount={6}
          onItemsRendered={accessible ? setRenderedRange : undefined}
          onScroll={
            onListScroll
              ? ({ scrollOffset }) =>
                  onListScroll({
                    scrollTop: scrollOffset,
                    scrollHeight: rows.length * rowHeight,
                    clientHeight: listHeight,
                  })
              : undefined
          }
          style={{ overflowX: "hidden" }}
        >
          {TreeSelectRow}
        </List>
      ) : (
        rows.map((row) => <Fragment key={flatRowKey(row)}>{renderRow(row, rowData)}</Fragment>)
      )}
    </div>
  );
};
