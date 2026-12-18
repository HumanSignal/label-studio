import type { ControlSize } from "../../ds-manifest/control-sizes";
import type { FC, ReactElement, ReactNode, HTMLAttributes, UIEventHandler } from "react";

export type SelectOptionData<T = any> = {
  value: T;
  label?: ReactNode;
  hidden?: boolean;
  disabled?: boolean;
  children?: SelectOptionData<T>[];
  /** Optional badge shown next to the option label. */
  badge?: string;
  /** Optional explanation shown in an info tooltip next to the option label. */
  description?: string;
  /** Custom row height (px) for virtual-list mode; defaults to VARIABLE_LIST_ITEM_HEIGHT (40). */
  height?: number;
};

/** Heights match the Button of the same name: smaller 24px, small 32px, medium 40px (default). */
export enum SelectSize {
  SMALLER = "smaller",
  SMALL = "small",
  MEDIUM = "medium",
}

export type SelectOption<T> = string | number | SelectOptionData<T>;

export type OptionProps = {
  value: any;
  label?: string;
  isOptionSelected?: boolean;
  disabled?: boolean;
  style?: any;
  multiple?: boolean;
  /** Draws the row's checkbox in multiple mode. Off when a custom row carries its own controls. */
  optionCheckbox?: boolean;
  onSelect?: () => void;
  isIndeterminate?: boolean;
  className?: string;
  /** When provided, renders custom content instead of default label (e.g. icon, Tag, badge) */
  optionRenderer?: FC<{ option: any; index: number }>;
  /** Full option object passed to optionRenderer */
  option?: any;
  /** Index passed to optionRenderer */
  optionIndex?: number;
  /** Optional icon rendered before the option label. */
  leadingIcon?: ReactNode;
  /** Applies a persistent emphasis treatment to the option. */
  highlighted?: boolean;
  /** A row to read: no control, no selection state, nothing to activate. */
  displayOnly?: boolean;
};

type ExtractStructOption<T> = T extends SelectOptionData ? T["value"] : never;
type ExtractPrimitiveOption<T> = T extends string | number ? T : never;
export type ExtractOption<T> =
  T extends SelectOption<any>
    ? T extends SelectOptionData<any>
      ? ExtractStructOption<T>
      : ExtractPrimitiveOption<T>
    : never;

export type ExtractValue<T, A extends SelectOption<T>[]> = A[number] extends { value: infer U } ? U : A[number];

export type SelectProps<T, A extends SelectOption<T>[]> = {
  label?: string;
  description?: string;
  /** Options list. */
  options?: A;
  /** Field name to group options by. Options with `option[groupBy]` are grouped under that value as a header; null/undefined go in an ungrouped leading section. */
  groupBy?: string;
  value?: ExtractOption<A[number]> | null;
  defaultValue?: ExtractOption<A[number]> | null;
  validate?: any;
  required?: boolean;
  skip?: boolean;
  placeholder?: ReactNode;
  triggerClassName?: string;
  contentClassName?: string;
  /** Attributes on the portaled option panel, including explicit viewer theme propagation. */
  contentProps?: Omit<HTMLAttributes<HTMLDivElement>, "children" | "className"> & {
    "data-theme"?: "light" | "dark";
    "data-color-scheme"?: "light" | "dark";
  };
  ghost?: boolean;
  width?: string;
  icon?: any;
  fieldProps?: any;
  /** @deprecated Use `invalid`. */
  error?: boolean;
  /** Draws the error state and sets `aria-invalid` on the trigger. */
  invalid?: boolean;
  /** Fires when the trigger loses focus, for form libraries that validate on blur. */
  onBlur?: (event: React.FocusEvent<HTMLButtonElement>) => void;
  autoSelectFirst?: boolean;
  searchable?: boolean;
  /** Allow a search value that does not match an option to be selected as a new option. */
  creatable?: boolean;
  /** Label template for the create option; `{value}` is replaced with the search value. */
  createOptionLabel?: string;
  searchPlaceholder?: string;
  /** Margin of the search field, replacing its default `m-1`; match it to the header's inset when there is one. */
  searchClassName?: string;
  /** Initial value for the search input field. Useful for restoring a previous search state. */
  defaultSearchValue?: string;
  ref?: React.Ref<HTMLSelectElement>;
  selectedValueRenderer?: FC<{ option: A[number]; index: number }>;
  optionRenderer?: FC<{ option: A[number]; index: number }>;
  dropdown?: any;
  testId?: string;
  searchFilter?: (option: any, queryString: string) => boolean;
  onChange?: (value: any) => void | false;
  setValue?: (value: ExtractOption<A>) => void;
  header?: string | FC | JSX.Element;
  /** Pinned between the search field and the options, e.g. column headings for a custom `optionRenderer`. */
  listHeader?: ReactNode;
  footer?: ReactNode;
  multiple?: boolean;
  /**
   * With `multiple`, picks stay pending until the Apply button in the footer is clicked: `onChange` fires once,
   * with the full list, on Apply. Closing without Apply discards the pending picks. Ignored without `multiple`.
   * The Apply button's test id is `${dataTestid}-apply`, or `select-apply` without `dataTestid`.
   */
  requireApply?: boolean;
  /**
   * In multiple mode, hide the checkbox at the start of every row. The row still toggles on click and a picked
   * row keeps the selected background and `aria-selected`, so a custom row only has to render its own controls.
   */
  optionCheckbox?: boolean;
  disabled?: boolean;
  /**
   * `true`: the trigger stays enabled so the dropdown can open for inspection, but option selection and bulk
   * actions (Select all / group All/None) are blocked; rows are dimmed and keep their selection state. Search
   * remains available when `searchable` is set.
   * `"display"`: the options are the values themselves, shown to read. Rows are at full contrast with no checkbox
   * and no selection state, a click or Enter does nothing and `onChange` never fires. Compose it with
   * `renderSelected` for the trigger, `optionRenderer` for the row and `listMeta` for a count.
   * Both are distinct from `disabled`, which greys out the trigger and prevents opening.
   */
  readOnly?: boolean | "display";
  /** First line of the scrolling list, e.g. a count: "9 skills", "1 of 20 skills". */
  listMeta?: ReactNode;
  /** Height cap of the list: px or a CSS length (default 300px). The virtual list takes a number. */
  listMaxHeight?: number | string;
  /** Shown when no option is left, replacing "No results found.". */
  emptyLabel?: ReactNode;
  /** Scroll events of the list, for infinite scroll. `event.target` is the element that scrolled. */
  onListScroll?: UIEventHandler<HTMLDivElement>;
  /** Test id of the search field (default `select-search-field`). */
  searchTestId?: string;
  triggerProps?: any;
  /** Replaces the trigger button with this element, e.g. a +N tile that opens a `readOnly="display"` list. */
  trigger?: ReactElement;
  isInline?: boolean;
  isLoading?: boolean;
  dataTestid?: string;
  size?: ControlSize | SelectSize | undefined;
  /**
   * How the trigger is drawn. `outlined` (default) is the field. `ghost` draws only the value, in the same box,
   * padding and caret room with a transparent border, and never opens: a read-only value in a column of
   * editable Selects, whose text and trailing content line up with theirs.
   */
  look?: "outlined" | "ghost";
  onSearch?: (value: string) => void;
  selectFirstIfEmpty?: boolean;
  renderSelected?: (selectedOptions?: A[number][], placeholder?: string) => React.ReactNode | string;
  isVirtualList?: boolean;
  /**
   * When true with `isVirtualList`, size the dropdown from a sample of the first
   * option labels (not a full longest-label scan). No-op without `isVirtualList`.
   */
  withDynamicWidth?: boolean;
  /** Max visible items in the virtual list before scrolling (default: ~7.5 / 300px). */
  virtualListMaxVisible?: number;
  loadMore?: () => void;
  pageSize?: number;
  page?: number;
  itemCount?: number;
  onClose?: () => void;
  onOpen?: () => void;
  /** Controlled open state. When provided, the dropdown open/close state is driven externally. */
  open?: boolean;
  alwaysShowSelectedGroup?: boolean;
  onSelectAllClick?: () => void;
  /** Accessible name for the "Select All" button, for consumers whose select-all reaches past the rendered items. */
  selectAllLabel?: string;
  /** When true (requires `multiple` + `groupBy`), shows "All" / "None" bulk-toggle buttons on group header hover. Fires a single `onChange` with the full updated array. */
  showGroupActions?: boolean;
  /**
   * Which trigger edge the dropdown is anchored to. Defaults to `"start"` (panel's leading edge on
   * the trigger's leading edge). Pass `"end"` to anchor the trailing edges instead — useful for a
   * panel wider than its trigger that would otherwise overflow the viewport, since Radix's `flip`
   * only flips the *side* (bottom↔top) and never the alignment.
   */
  align?: "start" | "center" | "end";
} & SelectVirtualizedProps &
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "placeholder" | "onChange" | "size">;

type ToNever<T> = {
  [key in keyof T]?: never;
};

type VirtualizedProps = {
  overscan?: number;
  estimateSize?: number;
  virtualizedTotal?: number;
  rootMargin?: string;
  onBottomReached?: () => void;
  onTopReached?: () => void;
};

type SelectVirtualizedProps =
  | ({
      virtualized?: false;
    } & ToNever<VirtualizedProps>)
  | ({
      virtualized: true;
    } & VirtualizedProps);
