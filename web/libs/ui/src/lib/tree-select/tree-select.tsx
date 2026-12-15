import { CaretDownIcon, MagnifyingGlassIcon } from "@humansignal/icons";
import { cnb as bem } from "@humansignal/core/lib/utils/bem";
import {
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ControlSize, controlIconWeight } from "../../ds-manifest/control-sizes";
import { cnm } from "../../utils/utils";
import { Badge } from "../badge/badge";
import { Button } from "../button/button";
import { Dropdown, type DropdownRef } from "../dropdown/dropdown";
import { Input } from "../input/input";
import { Spinner } from "../spinner/spinner";
import {
  hasNodeIcon,
  NodeIcon,
  TreeRows,
  type TreeRowsProps,
  type TreeSelectCheckState,
  type TreeSelectNode,
} from "./tree-rows";
import {
  deriveCheckStates,
  filterTree,
  findNode,
  flatMatches,
  selectableValues,
  textOfNode,
  toggleTreeValue,
  withDescendants,
  type TreeSearchFilter,
  visibleSelection,
} from "./tree-select-utils";
import "./tree-select-trigger.prefix.css";

const ALL_KEY = "$$all";
const FLAT_ROW_HEIGHT = 44;
const DROPDOWN_INDENT = 20;
const DROPDOWN_LIST_MAX_HEIGHT = 320;

/** What a custom `footer` gets to build its own Clear and Apply. */
export type TreeSelectFooterApi = {
  /** The selection as the list shows it, pending picks included. */
  values: string[];
  hasPendingChanges: boolean;
  apply: () => void;
  clear: () => void;
};

type EngineProps = Omit<
  TreeRowsProps,
  "expandedKeys" | "selectedValues" | "onToggleExpand" | "onToggleSelect" | "multiple"
>;

export type TreeSelectProps = EngineProps & {
  /** Only sets `aria-multiselectable`. Use `selection` to change what a row does. */
  multiple?: boolean;

  /** The selected values. Leave it off, with `defaultSelectedValues`, to let the tree keep them. */
  selectedValues?: string[];
  defaultSelectedValues?: string[];
  /** The new selection after a click, or after Apply with `requireApply`. */
  onChange?: (values: string[], nodes: TreeSelectNode[]) => void;
  /**
   * The row that was clicked, for a caller that computes the selection itself and passes each node's `checkState`.
   * With it and without `onChange`, the tree changes nothing on its own.
   */
  onToggleSelect?: (node: TreeSelectNode) => void;
  /** Parent and children are selected on their own: a parent does not bring its children, nor they it. */
  preventAutoChildSelection?: boolean;

  /** The expanded keys. Leave it off, with `defaultExpandedKeys`, to let the tree keep them. */
  expandedKeys?: string[];
  defaultExpandedKeys?: string[];
  onToggleExpand?: (node: TreeSelectNode) => void | Promise<void>;
  /** Called when a node with `isLeaf: false` and no children opens. The row waits on the returned promise. */
  onExpand?: (node: TreeSelectNode) => void | Promise<void>;
  /** Top-level nodes to leave out. */
  hiddenNodeFilter?: (node: TreeSelectNode) => boolean;

  /** `inline` (default) draws the tree in place; `dropdown` draws a trigger that opens it. */
  display?: "inline" | "dropdown";
  /** Height of the trigger. */
  size?: ControlSize;
  placeholder?: string;
  disabled?: boolean;
  /** Draws the trigger in its error state, as an invalid Select. */
  invalid?: boolean;
  /** Replaces the selected values in the trigger, e.g. with a SummaryLabel. */
  selectionTrigger?: ReactNode | ((selection: { values: string[]; nodes: TreeSelectNode[] }) => ReactNode);
  triggerClassName?: string;
  triggerProps?: HTMLAttributes<HTMLDivElement> & { "data-testid"?: string };
  /** When true, the trigger grows to fit wrapped values. */
  growableTrigger?: boolean;
  dropdownClassName?: string;
  dropdownStyle?: CSSProperties;
  /** Match the popover width to the trigger. Default true. */
  syncWidth?: boolean;
  /** Called when the dropdown opens or closes, e.g. to fetch on open. */
  onToggle?: (open: boolean) => void;

  searchable?: boolean;
  searchPlaceholder?: string;
  /** `client` (default) narrows `nodes` here; `server` only reports the query, and `nodes` arrive already narrowed. */
  searchMode?: "client" | "server";
  onSearch?: (query: string) => void;
  /** Client search: whether a node matches. The query arrives trimmed and lower-cased. Default: label or `searchBy`. */
  searchFilter?: TreeSearchFilter;
  /** Client search: `tree` (default) keeps matches under their parents; `flat` lists them with their path below. */
  searchResults?: "tree" | "flat";
  /** Characters before a client search narrows the tree. Default 1. */
  searchMinLength?: number;
  /** Shows a spinner in place of the rows. */
  isLoading?: boolean;

  /** A first row that selects every node, such as "All workspaces". Multiple selection only. */
  allLabel?: string;
  /** Picks stay pending until Apply; closing the dropdown drops them. Multiple selection only. */
  requireApply?: boolean;
  /** Above the search field. */
  header?: ReactNode;
  /** A line between the search field and the rows, such as "1 of 20 skills". */
  listMeta?: ReactNode;
  /** A column header right above the rows, aligned with them. */
  listHeader?: ReactNode;
  /** Under the rows. Replaces the Apply button of `requireApply`. */
  footer?: ReactNode | ((api: TreeSelectFooterApi) => ReactNode);
};

const sameValues = (a: readonly string[], b: readonly string[]) => {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((value) => set.has(value));
};

const toggleKey = (keys: string[], key: string) =>
  keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];

/**
 * One tree select: rows with lazy children and roving keyboard, with multiple, single or no selection, in place or
 * behind a trigger with search, an "all" row and Apply.
 */
export const TreeSelect = ({
  nodes,
  multiple,
  selection = "multiple",
  selectedValues,
  defaultSelectedValues,
  onChange,
  onToggleSelect,
  preventAutoChildSelection = false,
  expandedKeys,
  defaultExpandedKeys,
  onToggleExpand,
  onExpand,
  hiddenNodeFilter,
  loadingKeys,
  getNodeState,
  display = "inline",
  size,
  placeholder,
  disabled = false,
  invalid = false,
  selectionTrigger,
  triggerClassName,
  triggerProps,
  growableTrigger,
  dropdownClassName,
  dropdownStyle,
  syncWidth = true,
  onToggle,
  searchable = false,
  searchPlaceholder = "Search...",
  searchMode = "client",
  onSearch,
  searchFilter,
  searchResults = "tree",
  searchMinLength = 1,
  isLoading = false,
  allLabel,
  requireApply = false,
  header,
  listMeta,
  listHeader,
  footer,
  className,
  ariaLabel,
  ariaLabelledBy,
  indent,
  rowHeight,
  listMaxHeight,
  emptyState,
  ...rows
}: TreeSelectProps) => {
  const isDropdown = display === "dropdown";
  const single = selection === "single";
  const cascade = selection === "multiple" && !preventAutoChildSelection;
  const pendingMode = requireApply && selection === "multiple";
  /** The caller computes the selection itself, as the taxonomy trees do. */
  const callerOwnsSelection = onToggleSelect !== undefined && onChange === undefined;

  const baseNodes = useMemo(
    () => (hiddenNodeFilter ? nodes.filter((node) => !hiddenNodeFilter(node)) : nodes),
    [hiddenNodeFilter, nodes],
  );

  const [innerSelected, setInnerSelected] = useState<string[]>(defaultSelectedValues ?? []);
  const committed = selectedValues ?? innerSelected;
  const [pending, setPending] = useState<string[] | null>(null);
  const chosen = pending ?? committed;
  const hasPendingChanges = pending !== null && !sameValues(pending, committed);

  const [innerExpanded, setInnerExpanded] = useState<string[]>(defaultExpandedKeys ?? []);
  const [searchExpanded, setSearchExpanded] = useState<string[]>([]);
  const [innerLoading, setInnerLoading] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const dropdownRef = useRef<DropdownRef | null>(null);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const pendingLoads = useRef(new Set<string>());

  const searching = searchable && searchMode === "client" && query.trim().length >= searchMinLength;
  const flat = searching && searchResults === "flat";

  /** The server returned part of the tree, so a parent's children on screen are not all of its children. */
  const partialTree = searchable && searchMode === "server" && query.trim() !== "";
  /** With cascade a selected parent stands for its children, also those that arrive later. Not for a caller-owned one. */
  const current = useMemo(
    () => (cascade && !callerOwnsSelection ? withDescendants(baseNodes, chosen) : chosen),
    [baseNodes, callerOwnsSelection, cascade, chosen],
  );
  const currentSet = useMemo(() => new Set(current), [current]);

  const narrowed = useMemo(() => {
    if (!searching) return null;
    if (searchResults === "flat") {
      const matches = flatMatches(baseNodes, query, searchFilter).filter(
        ({ node }) => !single || !(node.children?.length || node.isLeaf === false),
      );
      return {
        nodes: matches.map(
          ({ node, path }): TreeSelectNode => ({
            ...node,
            children: undefined,
            isLeaf: true,
            description: path.length ? path.join(" / ") : undefined,
          }),
        ),
        expandedKeys: [] as string[],
      };
    }
    return filterTree(baseNodes, query, searchFilter);
  }, [baseNodes, query, searchFilter, searchResults, searching, single]);

  // Open the matches once per query: a new nodes array for the same query keeps what the user collapsed.
  // When the search ends, what it opened stays open, so the match is still in view.
  const expandedForQuery = useRef<string>();
  const searchExpandedRef = useRef(searchExpanded);
  searchExpandedRef.current = searchExpanded;
  useEffect(() => {
    if (!narrowed) {
      if (expandedForQuery.current !== undefined && expandedKeys === undefined) {
        const opened = searchExpandedRef.current;
        setInnerExpanded((keys) => Array.from(new Set([...keys, ...opened])));
      }
      expandedForQuery.current = undefined;
      return;
    }
    if (expandedForQuery.current === query) return;
    expandedForQuery.current = query;
    setSearchExpanded(narrowed.expandedKeys);
  }, [expandedKeys, narrowed, query]);

  const hasAll = !!allLabel && selection === "multiple";
  const allValues = useMemo(() => (hasAll ? selectableValues(baseNodes) : []), [baseNodes, hasAll]);
  const allSelected = useMemo(
    () => allValues.length > 0 && allValues.every((value) => currentSet.has(value)),
    [allValues, currentSet],
  );
  const showAll = hasAll && !searching && !partialTree && baseNodes.length > 0;

  const shownNodes = useMemo(() => {
    const list = narrowed ? narrowed.nodes : baseNodes;
    if (!showAll) return list;
    return [{ key: ALL_KEY, value: ALL_KEY, label: allLabel, isLeaf: true } as TreeSelectNode, ...list];
  }, [allLabel, baseNodes, narrowed, showAll]);

  const shownExpanded = searching ? searchExpanded : (expandedKeys ?? innerExpanded);

  const checkStates = useMemo(
    () => (callerOwnsSelection ? null : deriveCheckStates(baseNodes, currentSet, cascade)),
    [baseNodes, callerOwnsSelection, cascade, currentSet],
  );

  const resolveNodeState = useCallback(
    (node: TreeSelectNode): { checkState?: TreeSelectCheckState; disabled?: boolean } => {
      if (node.key === ALL_KEY) {
        const some = allValues.some((value) => currentSet.has(value));
        return { checkState: allSelected ? "checked" : some ? "indeterminate" : "unchecked" };
      }
      const own = getNodeState?.(node) ?? {};
      if (own.checkState !== undefined || node.checkState !== undefined || !checkStates) return own;
      return { ...own, checkState: checkStates.get(node.key) ?? "unchecked" };
    },
    [allSelected, allValues, checkStates, currentSet, getNodeState],
  );

  const mergedLoading = useMemo(() => {
    if (!innerLoading.size) return loadingKeys;
    return new Set([...(loadingKeys ?? []), ...innerLoading]);
  }, [innerLoading, loadingKeys]);

  const handleToggleExpand = useCallback(
    async (node: TreeSelectNode) => {
      const key = String(node.key);
      const opening = !(searching ? searchExpanded : (expandedKeys ?? innerExpanded)).includes(key);
      let toggled: void | Promise<void>;
      if (searching) {
        setSearchExpanded((keys) => toggleKey(keys, key));
      } else {
        if (expandedKeys === undefined) setInnerExpanded((keys) => toggleKey(keys, key));
        toggled = onToggleExpand?.(node);
      }
      if (opening && onExpand && node.isLeaf === false && !node.children?.length && !pendingLoads.current.has(key)) {
        pendingLoads.current.add(key);
        setInnerLoading((keys) => new Set(keys).add(key));
        try {
          await onExpand(node);
        } catch {
          // The caller reports its own failure; the node stays without children and loads again on the next expand.
        } finally {
          pendingLoads.current.delete(key);
          setInnerLoading((keys) => {
            const next = new Set(keys);
            next.delete(key);
            return next;
          });
        }
      }
      await toggled;
    },
    [expandedKeys, innerExpanded, onExpand, onToggleExpand, searchExpanded, searching],
  );

  const commit = useCallback(
    (values: string[]) => {
      if (selectedValues === undefined) setInnerSelected(values);
      const chosen = new Set(values);
      const picked: TreeSelectNode[] = [];
      const collect = (list: TreeSelectNode[]) => {
        for (const node of list) {
          if (chosen.has(node.value)) picked.push(node);
          if (node.children?.length) collect(node.children);
        }
      };
      collect(baseNodes);
      onChange?.(values, picked);
    },
    [baseNodes, onChange, selectedValues],
  );

  const handleToggleSelect = useCallback(
    (node: TreeSelectNode) => {
      if (callerOwnsSelection) {
        onToggleSelect?.(node);
        return;
      }
      let next: string[];
      if (node.key !== ALL_KEY) {
        next = toggleTreeValue(baseNodes, current, findNode(baseNodes, node.key) ?? node, {
          cascade,
          single,
          partialTree,
        });
      } else if (allSelected) {
        // Values the user cannot toggle here (disabled or hidden) stay as they are.
        const togglable = new Set(allValues);
        next = current.filter((value) => !togglable.has(value));
      } else {
        next = Array.from(new Set([...current, ...allValues]));
      }
      onToggleSelect?.(node);
      if (pendingMode) {
        setPending(next);
        return;
      }
      commit(next);
      if (single && isDropdown) {
        dropdownRef.current?.close();
        triggerRef.current?.focus();
      }
    },
    [
      allSelected,
      allValues,
      baseNodes,
      callerOwnsSelection,
      cascade,
      commit,
      current,
      isDropdown,
      onToggleSelect,
      partialTree,
      pendingMode,
      single,
    ],
  );

  // Rows are memoised on their handlers: keep one identity each, so a pick or an expand redraws only its own rows.
  const handlers = useRef({ handleToggleExpand, handleToggleSelect });
  handlers.current = { handleToggleExpand, handleToggleSelect };
  const stableToggleExpand = useCallback((node: TreeSelectNode) => handlers.current.handleToggleExpand(node), []);
  const stableToggleSelect = useCallback((node: TreeSelectNode) => handlers.current.handleToggleSelect(node), []);

  const changeQuery = useCallback(
    (value: string) => {
      setQuery(value);
      onSearch?.(value);
    },
    [onSearch],
  );

  const apply = useCallback(() => {
    if (pending !== null && !sameValues(pending, committed)) commit(pending);
    setPending(null);
    dropdownRef.current?.close();
    triggerRef.current?.focus();
  }, [commit, committed, pending]);

  const clear = useCallback(() => {
    if (pendingMode) setPending([]);
    else commit([]);
  }, [commit, pendingMode]);

  const handleDropdownToggle = (visible: boolean) => {
    setOpen(visible);
    if (!visible) {
      setPending(null);
      if (query) changeQuery("");
    }
    onToggle?.(visible);
  };

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      if (searchable) searchRef.current?.focus();
      else panelRef.current?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus();
    });
    return () => clearTimeout(timer);
  }, [open, searchable]);

  const treeLabel = ariaLabel ?? (isDropdown && !ariaLabelledBy ? (placeholder ?? "Options") : undefined);

  const tree = isLoading ? (
    <div className="min-h-20 w-full p-wide" data-testid="tree-select-loading">
      <Spinner fill />
    </div>
  ) : (
    <TreeRows
      {...rows}
      nodes={shownNodes}
      multiple={multiple}
      selection={selection}
      expandedKeys={shownExpanded}
      selectedValues={current}
      loadingKeys={mergedLoading}
      showLoadingRow={onExpand !== undefined}
      getNodeState={resolveNodeState}
      onToggleExpand={stableToggleExpand}
      onToggleSelect={stableToggleSelect}
      ariaLabel={treeLabel}
      ariaLabelledBy={ariaLabelledBy}
      indent={indent ?? (isDropdown ? DROPDOWN_INDENT : undefined)}
      rowHeight={rowHeight ?? (flat ? FLAT_ROW_HEIGHT : undefined)}
      listMaxHeight={listMaxHeight ?? (isDropdown ? DROPDOWN_LIST_MAX_HEIGHT : undefined)}
      emptyState={
        emptyState ??
        (searchable && query ? (
          <div className="px-base py-tight text-body-small text-neutral-content-subtler">No results found.</div>
        ) : undefined)
      }
      className={isDropdown ? undefined : className}
    />
  );

  const footerApi: TreeSelectFooterApi = { values: current, hasPendingChanges, apply, clear };
  const footerContent =
    typeof footer === "function" ? (
      footer(footerApi)
    ) : footer != null ? (
      footer
    ) : pendingMode ? (
      <div className="flex border-t border-neutral-border p-tight">
        <Button
          type="button"
          onClick={apply}
          variant="primary"
          look="filled"
          size="small"
          className="flex-1"
          disabled={!hasPendingChanges}
          aria-label="Apply tree selection"
          data-testid="tree-select-apply"
        >
          Apply
        </Button>
      </div>
    ) : null;

  const hasShell = searchable || header != null || listMeta != null || listHeader != null || footerContent != null;
  if (!isDropdown && !hasShell) return tree;

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && isDropdown) {
      event.preventDefault();
      event.stopPropagation();
      dropdownRef.current?.close();
      triggerRef.current?.focus();
    }
  };

  const panel = (
    <div
      ref={panelRef}
      className={cnm("flex min-h-0 w-full flex-col", !isDropdown && className)}
      data-testid="tree-select-panel"
      onKeyDown={handlePanelKeyDown}
    >
      {header}
      {searchable ? (
        <div className="p-tight">
          <Input
            ref={searchRef}
            size="small"
            value={query}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            leading={<MagnifyingGlassIcon size={16} weight="bold" aria-hidden />}
            onChange={(event) => changeQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown") return;
              const first = panelRef.current?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]');
              if (!first) return;
              event.preventDefault();
              first.focus();
            }}
          />
        </div>
      ) : null}
      {listMeta != null ? (
        <div
          className="px-base py-tighter text-end text-body-smaller text-neutral-content-subtler"
          data-testid="tree-select-list-meta"
        >
          {listMeta}
        </div>
      ) : null}
      {listHeader}
      <div className={cnm("min-h-0", (searchable || header != null) && "px-tighter")}>{tree}</div>
      {footerContent}
    </div>
  );

  if (!isDropdown) return panel;

  const committedNodes = visibleSelection(baseNodes, committed, cascade);
  const root = bem("multi-tree-select");
  let triggerContent: ReactNode;
  if (selectionTrigger !== undefined) {
    triggerContent =
      typeof selectionTrigger === "function"
        ? selectionTrigger({ values: committed, nodes: committedNodes })
        : selectionTrigger;
  } else if (!committedNodes.length || selection === "none") {
    triggerContent = <span className={root.elem("selection__placeholder").toClassName()}>{placeholder}</span>;
  } else if (single) {
    triggerContent = textOfNode(committedNodes[0]);
  } else {
    // A server search shows part of the tree, so "all" cannot be told from what is on screen.
    const committedSet = new Set(cascade && !callerOwnsSelection ? withDescendants(baseNodes, committed) : committed);
    const everything =
      hasAll && !partialTree && allValues.length > 0 && allValues.every((value) => committedSet.has(value));
    triggerContent = (
      <div className={root.elem("selection").toClassName()}>
        {everything ? (
          <Badge size={size === "smaller" ? "small" : undefined} data-testid="tree-select-tag">
            {allLabel}
          </Badge>
        ) : (
          committedNodes.map((node) => (
            <Badge
              key={node.key}
              size={size === "smaller" ? "small" : undefined}
              icon={hasNodeIcon(node) ? <NodeIcon node={node} spacing="" /> : undefined}
              data-testid="tree-select-tag"
            >
              {textOfNode(node)}
            </Badge>
          ))
        )}
      </div>
    );
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    triggerProps?.onKeyDown?.(event);
    if (event.defaultPrevented || disabled || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    dropdownRef.current?.toggle();
  };

  return (
    <div className={cnm(root.toClassName(), className)} data-size={size ?? "medium"}>
      <Dropdown.Trigger
        ref={dropdownRef}
        constrainHeight
        syncWidth={syncWidth}
        dropdownClassName={dropdownClassName}
        style={dropdownStyle}
        disabled={disabled}
        content={panel}
        onToggle={handleDropdownToggle}
      >
        <div
          {...triggerProps}
          ref={triggerRef}
          role={triggerProps?.role ?? "button"}
          tabIndex={triggerProps?.tabIndex ?? (disabled ? -1 : 0)}
          aria-expanded={open}
          aria-haspopup="tree"
          aria-disabled={disabled || undefined}
          aria-invalid={invalid || undefined}
          className={cnm(
            root.elem("input").mod({ growable: growableTrigger, invalid }).toClassName(),
            disabled && "cursor-not-allowed opacity-50",
            triggerClassName,
            triggerProps?.className,
          )}
          onKeyDown={handleTriggerKeyDown}
        >
          <span className={root.elem("value").toClassName()}>{triggerContent}</span>
          <div className={root.elem("icon").mod({ open }).toClassName()}>
            <CaretDownIcon weight={controlIconWeight(size)} />
          </div>
        </div>
      </Dropdown.Trigger>
    </div>
  );
};
