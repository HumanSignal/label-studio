import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { Field } from "../field/field";
import { SELECT_LIST_ROW_CLASS, Select } from "./select";

// Mock ResizeObserver which is used by cmdk
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Mock scrollIntoView
Element.prototype.scrollIntoView = mock();

// Mock the styles
mockModule("./select.module.css", () => ({
  selectTrigger: "selectTrigger",
  isInline: "isInline",
  isOpen: "isOpen",
  isDisabled: "isDisabled",
  sizeSmaller: "sizeSmaller",
  sizeSmall: "sizeSmall",
  selectCaret: "selectCaret",
  selectLoading: "selectLoading",
  valueInput: "valueInput",
  selectedItemsGroup: "selectedItemsGroup",
  selectedItemsHeader: "selectedItemsHeader",
  selectedItemsCaret: "selectedItemsCaret",
  selectedItemsTitle: "selectedItemsTitle",
  selectedItemsContent: "selectedItemsContent",
  content: "content",
  optionInset: "optionInset",
  multipleInset: "multipleInset",
  option: "option",
  optionRow: "optionRow",
  listRow: "listRow",
  ghost: "ghost",
  ghostCaret: "ghostCaret",
}));

// Mock react-window and react-window-infinite-loader to capture props
const mockVariableSizeList = mock();
mockModule("react-window", () => ({
  VariableSizeList: (props: any) => {
    mockVariableSizeList(props);
    // Render the items directly for testing
    const items = [];
    for (let i = 0; i < Math.min(props.itemCount, 5); i++) {
      items.push(
        <div key={i} data-testid={`virtual-item-${i}`}>
          {props.children({ index: i, style: {} })}
        </div>,
      );
    }
    return (
      <div data-testid="virtual-list" data-height={props.height} data-width={props.width}>
        {items}
      </div>
    );
  },
}));

mockModule("react-window-infinite-loader", () => ({
  __esModule: true,
  default: ({ children, ...props }: any) => {
    return children({
      onItemsRendered: mock(),
      ref: { current: null },
    });
  },
}));

function getLastVirtualListProps() {
  const calls = mockVariableSizeList.mock.calls;
  for (let i = calls.length - 1; i >= 0; i--) {
    const entry = calls[i];
    const props = Array.isArray(entry) ? entry[0] : entry;
    if (props && typeof props === "object" && "itemCount" in props) {
      return props;
    }
  }
  throw new Error("VariableSizeList was not called with list props");
}

function restorePrototypeDescriptor(name: "scrollWidth" | "offsetWidth", original?: PropertyDescriptor) {
  if (original) {
    Object.defineProperty(HTMLElement.prototype, name, original);
  } else {
    // @ts-expect-error - remove the test-only override
    delete HTMLElement.prototype[name];
  }
}

function mockElementWidths({ scrollWidth, triggerWidth }: { scrollWidth: number; triggerWidth: number }) {
  const originalScrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth");
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");

  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get() {
      return scrollWidth;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get() {
      if ((this as HTMLElement).getAttribute("aria-expanded") != null) {
        return triggerWidth;
      }
      return originalOffsetWidth?.get?.call(this) ?? 0;
    },
  });

  return () => {
    restorePrototypeDescriptor("scrollWidth", originalScrollWidth);
    restorePrototypeDescriptor("offsetWidth", originalOffsetWidth);
  };
}

describe("Select Component", () => {
  beforeEach(() => {
    mockVariableSizeList.mockClear();
  });

  describe("Basic Rendering", () => {
    it("names only the visible trigger and preserves hidden form submission", () => {
      const { container } = render(
        <form>
          <Select name="speed" options={["One"]} value="One" triggerProps={{ "aria-label": "Playback speed" }} />
        </form>,
      );
      expect(screen.getByLabelText("Playback speed")).toHaveAttribute("aria-expanded", "false");
      const backing = container.querySelector("select")!;
      expect(backing).toHaveAttribute("hidden");
      expect(backing).toHaveAttribute("aria-hidden", "true");
      expect(backing).toHaveAttribute("tabindex", "-1");
      expect(new window.FormData(container.querySelector("form")!).get("speed")).toBe("One");
    });

    it("keeps a trigger-provided label off the backing select", () => {
      render(<Select options={["One"]} value="One" triggerProps={{ "aria-label": "Speed" }} />);
      expect(screen.getByLabelText("Speed")).toHaveAttribute("aria-expanded", "false");
    });

    it("renders with placeholder", () => {
      render(<Select options={["Apple", "Banana"]} placeholder="Select a fruit" />);
      expect(screen.getByText("Select a fruit")).toBeInTheDocument();
    });

    it("renders with flat options", async () => {
      render(<Select options={["Apple", "Banana", "Cherry"]} placeholder="Select" />);

      // Open the dropdown
      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("Apple")).toBeInTheDocument();
        expect(screen.getByText("Banana")).toBeInTheDocument();
        expect(screen.getByText("Cherry")).toBeInTheDocument();
      });
    });

    it("renders with grouped options", async () => {
      const groupedOptions = [
        { label: "Fruits", children: ["Apple", "Banana"] },
        { label: "Vegetables", children: ["Carrot", "Broccoli"] },
      ];

      render(<Select options={groupedOptions as any} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("Fruits")).toBeInTheDocument();
        expect(screen.getByText("Apple")).toBeInTheDocument();
        expect(screen.getByText("Vegetables")).toBeInTheDocument();
        expect(screen.getByText("Carrot")).toBeInTheDocument();
      });
    });
  });

  describe("Virtual List Height Calculation", () => {
    const ITEM_HEIGHT = 40;
    const MAX_LIST_HEIGHT = 300;

    it("calculates correct height for flat options with virtual list", async () => {
      const flatOptions = ["Option 1", "Option 2", "Option 3"];

      render(<Select options={flatOptions as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(
        () => {
          const virtualList = screen.getByTestId("virtual-list");
          expect(virtualList).toBeInTheDocument();
          expect(virtualList).toHaveAttribute("data-height", String(3 * ITEM_HEIGHT));
        },
        { timeout: 3000 },
      );
    });

    it("calculates correct height for many flat options (capped at max visible)", async () => {
      const manyOptions = Array.from({ length: 20 }, (_, i) => `Option ${i + 1}`);

      render(<Select options={manyOptions as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(mockVariableSizeList).toHaveBeenCalled();
      });

      // With 20 options, height should be capped at 300px (CommandList max)
      const lastCall = getLastVirtualListProps();
      expect(lastCall.height).toBe(MAX_LIST_HEIGHT);
    });

    it("calculates correct height for grouped options using flatOptions count", async () => {
      // This is the key test for the filter dropdown bug fix
      // 2 groups with 3 children each = 6 total items
      const groupedOptions = [
        { label: "Tasks", children: ["Task 1", "Task 2", "Task 3"] },
        { label: "Annotations", children: ["Anno 1", "Anno 2", "Anno 3"] },
      ];

      render(<Select options={groupedOptions as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(mockVariableSizeList).toHaveBeenCalled();
      });

      // With 6 flattened items (3 + 3), height should be 6 * 40 = 240 (under the 300px cap)
      // NOT 2 * 40 = 80 (which would be wrong if using renderedOptions.length)
      const lastCall = getLastVirtualListProps();
      expect(lastCall.height).toBe(6 * ITEM_HEIGHT);
    });

    it("calculates correct height for single group with few children", async () => {
      // This reproduces the exact bug from the screenshot
      // 1 group with 2 children = 2 total items
      const groupedOptions = [{ label: "Tasks", children: ["Task 1", "Task 2"] }];

      render(<Select options={groupedOptions as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(mockVariableSizeList).toHaveBeenCalled();
      });

      // With 2 flattened items, height should be 2 * 40 = 80
      // NOT 1 * 40 = 40 (which was the bug - only counting the group element)
      const lastCall = getLastVirtualListProps();
      expect(lastCall.height).toBe(2 * ITEM_HEIGHT);
    });

    it("calculates correct height when searching flat options", async () => {
      const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry"];

      render(<Select options={options as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      // Type in search to filter
      const searchInput = screen.getByTestId("select-search-field");
      fireEvent.change(searchInput, { target: { value: "Ap" } });

      await waitFor(() => {
        // Should filter to Apple and Apricot (2 items)
        const lastCall = getLastVirtualListProps();
        expect(lastCall.height).toBe(2 * ITEM_HEIGHT);
      });
    });

    it("calculates correct height when searching grouped options", async () => {
      const groupedOptions = [
        { label: "Fruits", children: ["Apple", "Apricot", "Banana"] },
        { label: "Vegetables", children: ["Asparagus", "Artichoke", "Broccoli"] },
      ];

      render(<Select options={groupedOptions as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      // Type in search to filter - "Ap" should match Apple and Apricot only
      const searchInput = screen.getByTestId("select-search-field");
      fireEvent.change(searchInput, { target: { value: "Ap" } });

      await waitFor(() => {
        // When searching, options are flattened and filtered
        // "Ap" matches: Apple, Apricot = 2 items
        const lastCall = getLastVirtualListProps();
        expect(lastCall.height).toBe(2 * ITEM_HEIGHT);
      });
    });

    it("passes raw option data as itemData instead of prebuilt React elements", async () => {
      const options = Array.from({ length: 20 }, (_, i) => ({
        value: String(i),
        label: `Option ${i}`,
        badge: `id=${i}`,
      }));

      render(<Select options={options as any} isVirtualList={true} searchable={true} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(mockVariableSizeList).toHaveBeenCalled();
      });

      const lastCall = getLastVirtualListProps();
      expect(lastCall.itemData).toEqual(options);
      expect(lastCall.itemData[0].$$typeof).toBeUndefined();
      expect(lastCall.overscanCount).toBe(4);
    });

    it("renders visible virtual rows with optionRenderer and badge", async () => {
      const optionRenderer = mock(({ option }: { option: { label: string } }) => `rendered:${option.label}`);
      const options = Array.from({ length: 20 }, (_, i) => ({
        value: String(i),
        label: `Option ${i}`,
        badge: `id=${i}`,
      }));

      render(
        <Select
          options={options as any}
          isVirtualList={true}
          searchable={true}
          placeholder="Select"
          optionRenderer={optionRenderer}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("rendered:Option 0")).toBeInTheDocument();
        expect(screen.getByText("id=0")).toBeInTheDocument();
      });

      expect(optionRenderer.mock.calls.length).toBeLessThanOrEqual(5);
      expect(screen.queryByText("rendered:Option 19")).not.toBeInTheDocument();
    });
  });

  describe("Custom option rows", () => {
    it("lets a custom row span the option width so trailing cells line up across rows", async () => {
      render(
        <Select
          options={[{ value: "a", label: "A" }]}
          placeholder="Select"
          optionRenderer={({ option }: { option: { label: string } }) => <span>row:{option.label}</span>}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const row = await screen.findByText("row:A");
      expect(row.parentElement).toHaveClass("flex-1");
    });

    it("keeps plain labels sized to their text", async () => {
      render(<Select options={[{ value: "a", label: "Plain" }]} placeholder="Select" />);

      fireEvent.click(screen.getByRole("button"));

      expect(await screen.findByText("Plain")).not.toHaveClass("flex-1");
    });
  });

  describe("Infinite Loading Support", () => {
    it("supports loadMore callback for infinite scroll", async () => {
      const loadMore = mock();
      const options = Array.from({ length: 10 }, (_, i) => `Option ${i + 1}`);

      render(
        <Select
          options={options as any}
          isVirtualList={true}
          searchable={true}
          loadMore={loadMore}
          itemCount={100}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByTestId("virtual-list")).toBeInTheDocument();
      });

      // The InfiniteLoader should be set up for infinite scroll
      expect(mockVariableSizeList).toHaveBeenCalled();
    });

    it("maintains correct height calculation with paginated flat options", async () => {
      const loadMore = mock();
      // Simulate first page of 10 items loaded
      const options = Array.from({ length: 10 }, (_, i) => `User ${i + 1}`);

      render(
        <Select
          options={options as any}
          isVirtualList={true}
          searchable={true}
          loadMore={loadMore}
          itemCount={100} // Total available
          placeholder="Select a user"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(mockVariableSizeList).toHaveBeenCalled();
      });

      // Height should be based on loaded items (10 * 40 = 400), capped at 300
      const lastCall = getLastVirtualListProps();
      expect(lastCall.height).toBe(300);
    });
  });

  describe("Virtual List Dynamic Width", () => {
    it("sizes the virtual list from a sample of option labels when withDynamicWidth is set", async () => {
      const measuredWidth = 420;
      const restoreWidths = mockElementWidths({ scrollWidth: measuredWidth, triggerWidth: 200 });

      try {
        render(
          <Select
            options={["Short", "A much longer option label"] as any}
            isVirtualList={true}
            withDynamicWidth={true}
            searchable={true}
            placeholder="Select"
          />,
        );

        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => {
          const lastCall = getLastVirtualListProps();
          expect(lastCall.width).toBe(measuredWidth);
        });
      } finally {
        restoreWidths();
      }
    });

    it("never renders the virtual list narrower than its popover", async () => {
      const restoreWidths = mockElementWidths({ scrollWidth: 150, triggerWidth: 160 });

      try {
        render(
          <Select
            options={["ada", "bob"] as any}
            isVirtualList={true}
            withDynamicWidth={true}
            searchable={true}
            placeholder="Select"
          />,
        );

        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => {
          const lastCall = getLastVirtualListProps();
          expect(lastCall.width).toBe(160);
          expect(lastCall.style).toMatchObject({ minWidth: "100%", maxWidth: "100%" });
        });
      } finally {
        restoreWidths();
      }
    });

    it("does not render the width sizer while the dropdown is closed", () => {
      render(
        <Select
          options={["Short", "A much longer option label"] as any}
          isVirtualList={true}
          withDynamicWidth={true}
          searchable={true}
          placeholder="Select"
        />,
      );

      expect(screen.queryByTestId("virtual-list-width-sizer")).not.toBeInTheDocument();
    });

    it("treats withDynamicWidth as a no-op without isVirtualList", async () => {
      render(
        <Select
          options={["Short", "A much longer option label"] as any}
          withDynamicWidth={true}
          searchable={true}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("A much longer option label")).toBeInTheDocument();
      });
      expect(screen.queryByTestId("virtual-list")).not.toBeInTheDocument();
      expect(screen.queryByTestId("virtual-list-width-sizer")).not.toBeInTheDocument();
    });

    it("keeps virtual list width at 100% when withDynamicWidth is unset", async () => {
      render(
        <Select options={["Short", "A much longer option label"] as any} isVirtualList={true} placeholder="Select" />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(getLastVirtualListProps().width).toBe("100%");
      });
    });

    it("adds the scrollbar gutter only when content overflows the height cap", async () => {
      const measuredWidth = 420;
      const restoreWidths = mockElementWidths({ scrollWidth: measuredWidth, triggerWidth: 200 });
      const overflowingOptions = Array.from({ length: 20 }, (_, i) => `Option ${i + 1}`);

      try {
        render(
          <Select
            options={overflowingOptions as any}
            isVirtualList={true}
            withDynamicWidth={true}
            searchable={true}
            placeholder="Select"
          />,
        );

        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => {
          const lastCall = getLastVirtualListProps();
          expect(lastCall.height).toBe(300);
          expect(lastCall.width).toBe(measuredWidth + 16);
        });
      } finally {
        restoreWidths();
      }
    });

    it("adds the scrollbar gutter when item heights land exactly on the cap but more items remain", async () => {
      const measuredWidth = 420;
      const restoreWidths = mockElementWidths({ scrollWidth: measuredWidth, triggerWidth: 200 });
      const overflowingOptions = Array.from({ length: 20 }, (_, i) => `Option ${i + 1}`);

      try {
        render(
          <Select
            options={overflowingOptions as any}
            isVirtualList={true}
            withDynamicWidth={true}
            searchable={true}
            virtualListMaxVisible={3}
            placeholder="Select"
          />,
        );

        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => {
          const lastCall = getLastVirtualListProps();
          expect(lastCall.height).toBe(3 * 40);
          expect(lastCall.width).toBe(measuredWidth + 16);
        });
      } finally {
        restoreWidths();
      }
    });

    it("does not add the scrollbar gutter when items fill the cap exactly with none remaining", async () => {
      const measuredWidth = 420;
      const restoreWidths = mockElementWidths({ scrollWidth: measuredWidth, triggerWidth: 200 });

      try {
        render(
          <Select
            options={["A", "B", "C"] as any}
            isVirtualList={true}
            withDynamicWidth={true}
            searchable={true}
            virtualListMaxVisible={3}
            placeholder="Select"
          />,
        );

        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => {
          const lastCall = getLastVirtualListProps();
          expect(lastCall.height).toBe(3 * 40);
          expect(lastCall.width).toBe(measuredWidth);
        });
      } finally {
        restoreWidths();
      }
    });

    it("lets virtualListMaxVisible override the 300px height cap", async () => {
      const manyOptions = Array.from({ length: 20 }, (_, i) => `Option ${i + 1}`);

      render(
        <Select
          options={manyOptions as any}
          isVirtualList={true}
          searchable={true}
          virtualListMaxVisible={3}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(getLastVirtualListProps().height).toBe(3 * 40);
      });
    });

    it("samples only the first 16 options for dynamic width and ignores the rest", async () => {
      const options = [
        ...Array.from({ length: 16 }, (_, i) => `Short ${i}`),
        "This is a much longer option that a sort-by-length scan would have picked",
      ];

      render(
        <Select
          options={options as any}
          isVirtualList={true}
          withDynamicWidth={true}
          searchable={true}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const sizer = await screen.findByTestId("virtual-list-width-sizer");
      expect(sizer.children).toHaveLength(16);
      expect(sizer).toHaveTextContent("Short 0");
      expect(sizer).toHaveTextContent("Short 15");
      expect(sizer).not.toHaveTextContent("This is a much longer option");
    });

    it("gives the width sizer the single-option inset", async () => {
      render(
        <Select
          options={["Alpha"] as any}
          isVirtualList={true}
          withDynamicWidth={true}
          searchable={true}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const sizer = await screen.findByTestId("virtual-list-width-sizer");
      expect(sizer).toHaveClass("optionInset");
      expect(sizer).not.toHaveClass("multipleInset");
    });

    it("mirrors multiple-option padding, checkbox, and description icon in the width sizer", async () => {
      render(
        <Select
          options={[{ value: "a", label: "Alpha", description: "Help text" }] as any}
          isVirtualList={true}
          withDynamicWidth={true}
          multiple={true}
          searchable={true}
          placeholder="Select"
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const sizer = await screen.findByTestId("virtual-list-width-sizer");
      const row = sizer.firstElementChild as HTMLElement;
      const inner = row.firstElementChild as HTMLElement;
      // The sizer sits outside the popup, so it declares the inset variables itself; otherwise its rows measure
      // without padding and the list comes out narrower than the real options.
      expect(sizer).toHaveClass("optionInset", "multipleInset");
      expect(row).toHaveClass("option");
      expect(inner).toHaveClass("optionRow");
      expect(screen.getByTestId("select-popup")).toHaveClass("optionInset", "multipleInset");
      expect(inner.querySelector('input[type="checkbox"]')).toBeInTheDocument();
      expect(sizer.querySelector("svg")).toBeInTheDocument();
    });
  });

  describe("List header", () => {
    it("pins the list header between the search field and the options", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          searchable
          header={<div data-testid="custom-header">Header</div>}
          listHeader={<div data-testid="list-header">Columns</div>}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const listHeader = await screen.findByTestId("list-header");
      const search = screen.getByTestId("select-search-field");
      const list = document.querySelector("[data-slot='command-list']");
      const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(follows(screen.getByTestId("custom-header"), search)).toBe(true);
      expect(follows(search, listHeader)).toBe(true);
      expect(list?.contains(listHeader)).toBe(false);
      expect(follows(listHeader, list as Node)).toBe(true);
    });
  });

  describe("Option inset", () => {
    it("exports the list row class that carries the option inset", () => {
      expect(SELECT_LIST_ROW_CLASS).toBe("listRow");
    });

    it("pads every option row through the inset variables", async () => {
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" />);
      fireEvent.click(screen.getByRole("button"));
      const option = await screen.findByTestId("select-option-Apple");
      expect(option.className).toContain("option");
      expect(option.querySelector(".optionRow")).toBeInTheDocument();
      expect(screen.getByTestId("select-popup")).toHaveClass("optionInset");
      expect(screen.getByTestId("select-popup").className).not.toContain("multipleInset");
    });

    it("switches the popup to the multiple inset when options are picked several at a time", async () => {
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" multiple />);
      fireEvent.click(screen.getByRole("button"));
      await screen.findByTestId("select-option-Apple");
      expect(screen.getByTestId("select-popup")).toHaveClass("optionInset", "multipleInset");
    });
  });

  describe("Ghost look", () => {
    const roles = [
      { value: "AN", label: "Annotator" },
      { value: "RE", label: "Reviewer" },
    ] as any;

    it("draws the value in the trigger box without a button, so it never opens", () => {
      render(
        <Select
          look="ghost"
          value="RE"
          options={roles}
          dataTestid="role"
          size="small"
          triggerClassName="extra"
          renderSelected={() => <span>Reviewer, Inactive</span>}
        />,
      );
      const trigger = screen.getByTestId("role");
      expect(trigger.tagName).toBe("DIV");
      expect(trigger).toHaveClass("selectTrigger", "ghost", "sizeSmall", "extra");
      expect(trigger).toHaveAttribute("data-look", "ghost");
      expect(trigger).toHaveTextContent("Reviewer, Inactive");
      expect(screen.queryByRole("button")).toBeNull();
      fireEvent.click(trigger);
      expect(screen.queryByTestId("select-popup")).toBeNull();
    });

    it("keeps the caret's room so trailing content lines up with an outlined Select", () => {
      render(<Select look="ghost" value="AN" options={roles} dataTestid="role" />);
      const caret = screen.getByTestId("role").querySelector(".ghostCaret");
      expect(caret).toBeInTheDocument();
      expect(caret).toHaveAttribute("aria-hidden", "true");
    });

    it("shows the selected label through selectedValueRenderer like the outlined trigger", () => {
      render(
        <Select
          look="ghost"
          value="AN"
          options={roles}
          dataTestid="role"
          selectedValueRenderer={(option: any) => <span>{`Role: ${option?.label}`}</span>}
        />,
      );
      expect(screen.getByTestId("role")).toHaveTextContent("Role: Annotator");
    });
  });

  describe("Search inset", () => {
    it("keeps the default margin unless searchClassName replaces it", async () => {
      const { unmount } = render(<Select options={["Apple"] as any} placeholder="Select" searchable />);
      fireEvent.click(screen.getByRole("button"));
      const wrapper = (await screen.findByTestId("select-search-field")).closest("[data-slot='command-input-wrapper']");
      expect(wrapper).toHaveClass("m-1");
      unmount();

      render(<Select options={["Apple"] as any} placeholder="Select" searchable searchClassName="mx-tight my-1" />);
      fireEvent.click(screen.getByRole("button"));
      const inset = (await screen.findByTestId("select-search-field")).closest("[data-slot='command-input-wrapper']");
      expect(inset).toHaveClass("mx-tight");
      expect(inset).not.toHaveClass("m-1");
    });
  });

  describe("Footer Support", () => {
    it("renders footer content when provided", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          footer={<div data-testid="custom-footer">Custom Footer</div>}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByTestId("custom-footer")).toBeInTheDocument();
        expect(screen.getByText("Custom Footer")).toBeInTheDocument();
      });
    });

    it("keeps the footer outside the scrollable list so a long list cannot push it out of view", async () => {
      const manyOptions = Array.from({ length: 50 }, (_, index) => `Option ${index}`);
      render(
        <Select
          options={manyOptions as any}
          placeholder="Select"
          footer={<div data-testid="custom-footer">Custom Footer</div>}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      const footer = await screen.findByTestId("custom-footer");
      const list = document.querySelector("[data-slot='command-list']");
      expect(list).not.toBeNull();
      expect(list?.contains(footer)).toBe(false);
      expect(list?.className).not.toContain("max-h-none");
    });

    it("lets the virtual list size itself instead of capping the container", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          isVirtualList={true}
          footer={<div data-testid="custom-footer">Custom Footer</div>}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await screen.findByTestId("custom-footer");
      expect(document.querySelector("[data-slot='command-list']")?.className).toContain("max-h-none");
    });
  });

  describe("Select All", () => {
    const openSelectAllDropdown = (extraProps: Record<string, unknown> = {}) => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select fruits"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          alwaysShowSelectedGroup={true}
          onSelectAllClick={mock()}
          {...extraProps}
        />,
      );

      fireEvent.click(screen.getAllByRole("button")[0]);
    };

    it("describes the select all action as covering the rendered items by default", async () => {
      openSelectAllDropdown();

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Select all rendered items" })).toBeInTheDocument();
      });
    });

    it("lets consumers describe what select all covers", async () => {
      openSelectAllDropdown({ selectAllLabel: "Select all members matching the current filters" });

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Select all members matching the current filters" }),
        ).toBeInTheDocument();
      });
    });
  });

  describe("Selection Behavior", () => {
    it("selects an option when clicked", async () => {
      const onChange = mock();

      render(
        <Select options={["Apple", "Banana", "Cherry"] as any} placeholder="Select a fruit" onChange={onChange} />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("Banana")).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText("Banana"));

      expect(onChange).toHaveBeenCalledWith("Banana");
    });

    it("handles multiple selection", async () => {
      const onChange = mock();

      render(
        <Select
          options={["Apple", "Banana", "Cherry"] as any}
          placeholder="Select fruits"
          onChange={onChange}
          multiple={true}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("Apple")).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByText("Cherry"));

      expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("drops the row checkbox with optionCheckbox off while rows still toggle", async () => {
      const onChange = mock();

      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select fruits"
          onChange={onChange}
          multiple={true}
          optionCheckbox={false}
        />,
      );

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("Apple")).toBeInTheDocument();
      });

      expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
      fireEvent.click(screen.getByText("Apple"));
      expect(onChange).toHaveBeenCalledWith(["Apple"]);
    });
  });

  describe("Edge Cases", () => {
    it("handles empty options", async () => {
      render(<Select options={[] as any} placeholder="No options" searchable={true} />);

      fireEvent.click(screen.getByRole("button"));

      await waitFor(() => {
        expect(screen.getByText("No results found.")).toBeInTheDocument();
      });
    });

    it("handles disabled state", () => {
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" disabled={true} />);

      const trigger = screen.getByRole("button");
      expect(trigger).toBeDisabled();
    });
  });

  describe("Label and description", () => {
    it("renders with label and description when provided", () => {
      render(
        <Select options={["A", "B"] as any} placeholder="Pick" label="Choose one" description="Optional helper text" />,
      );
      expect(screen.getByText("Choose one")).toBeInTheDocument();
      expect(screen.getByText("Optional helper text")).toBeInTheDocument();
    });

    it("is named and described by the Field around it", () => {
      render(
        <Field label="Organization role" error="Pick a role">
          <Select options={["A", "B"] as any} placeholder="Pick" />
        </Field>,
      );
      const trigger = screen.getByLabelText("Organization role");
      expect(trigger.tagName).toBe("BUTTON");
      expect(trigger.getAttribute("aria-describedby")).toBe(`${trigger.id}-message`);
      expect(document.getElementById(`${trigger.id}-message`)?.textContent).toContain("Pick a role");
    });

    it("keeps the trigger id of triggerProps over the plain id", () => {
      render(<Select id="plain" triggerProps={{ id: "from-trigger" }} options={["A"] as any} placeholder="Pick" />);
      expect(document.getElementById("from-trigger")?.tagName).toBe("BUTTON");
      expect(document.getElementById("plain")).toBeNull();
    });
  });

  describe("SelectedItemsGroup (multiple + searchable + virtual list)", () => {
    it("shows selected items group when multiple selections exist", async () => {
      render(
        <Select
          options={["Apple", "Banana", "Cherry"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByText("Banana"));
      await waitFor(() => {
        expect(screen.getByText("Selected items")).toBeInTheDocument();
        expect(screen.getByText("2")).toBeInTheDocument(); // badge count
      });
    });

    it("deselects item from selected group when clicking option", async () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByText("Banana"));
      await waitFor(() => expect(screen.getByText("Selected items")).toBeInTheDocument());
      const header = screen.getByRole("button", { name: /Selected items group/i });
      fireEvent.click(header);
      await waitFor(() => expect(screen.getAllByTestId("select-option-Apple").length).toBeGreaterThan(0));
      const appleOptions = screen.getAllByTestId("select-option-Apple");
      fireEvent.click(appleOptions[0]);
      expect(onChange).toHaveBeenCalled();
    });

    it("shows Selected items group with 0 when alwaysShowSelectedGroup and none selected", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          alwaysShowSelectedGroup={true}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Selected items")).toBeInTheDocument());
      expect(screen.getByText("0")).toBeInTheDocument();
      const header = screen.getByRole("button", { name: /Selected items group/i });
      expect(header).toBeDisabled();
    });
  });

  describe("Search and callbacks", () => {
    it("calls onSearch when search input changes", async () => {
      const onSearch = mock();
      render(
        <Select options={["Apple", "Banana"] as any} placeholder="Select" searchable={true} onSearch={onSearch} />,
      );
      fireEvent.click(screen.getByRole("button"));
      const searchInput = screen.getByTestId("select-search-field");
      fireEvent.change(searchInput, { target: { value: "App" } });
      await waitFor(() => expect(onSearch).toHaveBeenCalledWith("App"));
    });

    it("uses custom searchFilter when provided", async () => {
      const searchFilter = mock((option: any, q: string) => {
        const label = option?.label ?? option;
        return String(label).toLowerCase().startsWith(q.toLowerCase());
      });
      render(
        <Select
          options={["Apple", "Apricot", "Banana"] as any}
          placeholder="Select"
          searchable={true}
          searchFilter={searchFilter}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      const searchInput = screen.getByTestId("select-search-field");
      fireEvent.change(searchInput, { target: { value: "Ap" } });
      await waitFor(() => expect(searchFilter).toHaveBeenCalled());
    });
  });

  describe("Open/close callbacks", () => {
    it("calls onOpen when dropdown opens and onClose when option selected (single)", async () => {
      const onOpen = mock();
      const onClose = mock();
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" onOpen={onOpen} onClose={onClose} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(onOpen).toHaveBeenCalled());
      fireEvent.click(screen.getByText("Apple"));
      await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it("closes when an outside container scrolls so the panel cannot drift from its trigger", async () => {
      const onClose = mock();
      render(
        <div data-testid="scroller">
          <Select options={["Apple", "Banana"] as any} placeholder="Select" onClose={onClose} />
        </div>,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByTestId("select-popup")).toBeInTheDocument());

      fireEvent.scroll(screen.getByTestId("scroller"));

      await waitFor(() => expect(screen.queryByTestId("select-popup")).not.toBeInTheDocument());
      expect(onClose).toHaveBeenCalled();
    });

    it("stays open when the options list itself scrolls", async () => {
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByTestId("select-popup")).toBeInTheDocument());

      fireEvent.scroll(screen.getByText("Apple"));

      expect(screen.getByTestId("select-popup")).toBeInTheDocument();
    });

    it("stays open when an element that does not contain the trigger scrolls", async () => {
      render(
        <>
          <input data-testid="search" />
          <Select options={["Apple", "Banana"] as any} placeholder="Select" />
        </>,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByTestId("select-popup")).toBeInTheDocument());

      fireEvent.scroll(screen.getByTestId("search"));

      expect(screen.getByTestId("select-popup")).toBeInTheDocument();
    });
  });

  describe("renderSelected and selectFirstIfEmpty", () => {
    it("uses renderSelected when provided", async () => {
      const renderSelected = mock((selected: any[], placeholder: string) =>
        selected.length ? selected.map((s) => s?.label ?? s).join(", ") : placeholder,
      );
      render(<Select options={["Apple", "Banana"] as any} placeholder="Pick one" renderSelected={renderSelected} />);
      expect(renderSelected).toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      await waitFor(() => expect(renderSelected).toHaveBeenCalledWith(expect.any(Array), "Pick one"));
    });

    it("selects first option when selectFirstIfEmpty and no value", () => {
      const onChange = mock();
      render(
        <Select
          options={[{ value: "a", label: "Option A" }] as any}
          placeholder="Select"
          selectFirstIfEmpty={true}
          onChange={onChange}
        />,
      );
      expect(screen.getByText("Option A")).toBeInTheDocument();
    });
  });

  describe("Loading and trigger attributes", () => {
    it("shows Loading when isLoading", async () => {
      render(<Select options={["A", "B"] as any} placeholder="Select" isLoading={true} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Loading...")).toBeInTheDocument());
    });

    it("applies data-testid from props when provided", () => {
      render(<Select options={["A"] as any} placeholder="Select" dataTestid="my-select" />);
      expect(screen.getByTestId("my-select")).toBeInTheDocument();
    });
  });

  describe("Option keyboard navigation", () => {
    it("selects option on Enter key", async () => {
      const onChange = mock();
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" onChange={onChange} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      const option = screen.getByTestId("select-option-Apple");
      option.focus();
      fireEvent.keyDown(option, { key: "Enter" });
      expect(onChange).toHaveBeenCalledWith("Apple");
    });

    it("selects option on Space key", async () => {
      const onChange = mock();
      render(<Select options={["Banana"] as any} placeholder="Select" onChange={onChange} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Banana")).toBeInTheDocument());
      const option = screen.getByTestId("select-option-Banana");
      option.focus();
      fireEvent.keyDown(option, { key: " " });
      expect(onChange).toHaveBeenCalledWith("Banana");
    });
  });

  describe("Group option with multiple", () => {
    it("toggles all children when clicking group header in multiple mode", async () => {
      const onChange = mock();
      const options = [
        {
          label: "Fruits",
          children: [
            { value: "a", label: "Apple" },
            { value: "b", label: "Banana" },
          ],
        },
      ];
      render(<Select options={options as any} placeholder="Select" multiple={true} onChange={onChange} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Fruits")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Fruits"));
      expect(onChange).toHaveBeenCalled();
    });
  });

  describe("SelectedItemsGroup disabled and deselect all", () => {
    it("does not deselect when clicking option in selected group if disabled", () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          disabled={true}
          onChange={onChange}
        />,
      );
      const trigger = screen.getByRole("button");
      expect(trigger).toBeDisabled();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("deselects all when clicking deselect all checkbox in selected group", async () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana", "Cherry"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByText("Banana"));
      await waitFor(() => expect(screen.getByText("Selected items")).toBeInTheDocument());
      const checkboxes = screen.getAllByRole("checkbox");
      const deselectAllCheckbox = checkboxes[0];
      fireEvent.click(deselectAllCheckbox);
      expect(onChange).toHaveBeenCalled();
    });

    it("collapses selected group when all items are deselected", async () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          multiple={true}
          searchable={true}
          isVirtualList={true}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByText("Banana"));
      await waitFor(() => expect(screen.getByText("Selected items")).toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: /Selected items group/i }));
      await waitFor(() => expect(screen.getAllByTestId("select-option-Apple").length).toBeGreaterThan(0));
      const appleOptions = screen.getAllByTestId("select-option-Apple");
      fireEvent.click(appleOptions[0]);
      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const bananaOptions = screen.getAllByTestId("select-option-Banana");
      fireEvent.click(bananaOptions[0]);
      await waitFor(() => expect(screen.getByText("Select")).toBeInTheDocument());
    });
  });

  describe("Controlled value (externalValue)", () => {
    it("syncs to external value when value prop changes", async () => {
      const { rerender } = render(
        <Select options={["Apple", "Banana", "Cherry"] as any} placeholder="Select" value="Apple" />,
      );
      expect(screen.getByText("Apple")).toBeInTheDocument();
      rerender(<Select options={["Apple", "Banana", "Cherry"] as any} placeholder="Select" value="Banana" />);
      await waitFor(() => expect(screen.getByText("Banana")).toBeInTheDocument());
    });

    it("syncs to external value object with value key", () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          value={{ value: "Apple", label: "Apple" } as any}
        />,
      );
      expect(screen.getByText("Apple")).toBeInTheDocument();
    });
  });

  describe("defaultSearchValue and open/close", () => {
    it("restores defaultSearchValue when opening and resets when closing", async () => {
      const onSearch = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          searchable={true}
          defaultSearchValue="Ap"
          onSearch={onSearch}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(onSearch).toHaveBeenCalledWith("Ap"));
      const searchInput = screen.getByTestId("select-search-field");
      expect((searchInput as HTMLInputElement).value).toBe("Ap");
      fireEvent.click(screen.getByText("Apple"));
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => {
        expect(screen.getByTestId("select-search-field")).toBeInTheDocument();
      });
      expect((screen.getByTestId("select-search-field") as HTMLInputElement).value).toBe("Ap");
    });
  });

  describe("Option keyboard ArrowDown and ArrowUp", () => {
    it("moves focus to next option on ArrowDown", async () => {
      render(<Select options={["Apple", "Banana", "Cherry"] as any} placeholder="Select" />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      const first = screen.getByTestId("select-option-Apple");
      first.focus();
      fireEvent.keyDown(first, { key: "ArrowDown" });
      expect(document.activeElement).toBe(screen.getByTestId("select-option-Banana"));
    });

    it("moves focus to previous option on ArrowUp", async () => {
      render(<Select options={["Apple", "Banana", "Cherry"] as any} placeholder="Select" />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Banana")).toBeInTheDocument());
      const second = screen.getByTestId("select-option-Banana");
      second.focus();
      fireEvent.keyDown(second, { key: "ArrowUp" });
      expect(document.activeElement).toBe(screen.getByTestId("select-option-Apple"));
    });
  });

  describe("Single select with grouped options", () => {
    it("renders group label as non-interactive header when not multiple", async () => {
      const options = [
        {
          label: "Fruits",
          children: [
            { value: "a", label: "Apple" },
            { value: "b", label: "Banana" },
          ],
        },
      ];
      render(<Select options={options as any} placeholder="Select" />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Fruits")).toBeInTheDocument());
      expect(screen.getByText("Fruits").tagName).toBe("DIV");
    });
  });

  describe("selectedValueRenderer", () => {
    it("uses selectedValueRenderer for each selected option in display", async () => {
      const selectedValueRenderer = mock((option: any) => (
        <span data-testid="custom-label">{option?.label ?? option}</span>
      ));
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Pick"
          selectedValueRenderer={selectedValueRenderer as any}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      expect(selectedValueRenderer).toHaveBeenCalled();
      expect(screen.getByTestId("custom-label")).toBeInTheDocument();
      expect(screen.getByTestId("custom-label").textContent).toBe("Apple");
    });
  });

  describe("Trigger size and props", () => {
    it("applies size smaller to trigger", () => {
      render(<Select options={["A"] as any} placeholder="Select" size="smaller" />);
      const trigger = screen.getByRole("button");
      expect(trigger).toHaveClass("sizeSmaller");
    });

    it("applies size small to trigger", () => {
      render(<Select options={["A"] as any} placeholder="Select" size="small" />);
      const trigger = screen.getByRole("button");
      expect(trigger).toHaveClass("sizeSmall");
    });

    it("spreads triggerProps onto trigger", () => {
      render(<Select options={["A"] as any} placeholder="Select" triggerProps={{ "data-foo": "bar" }} />);
      expect(screen.getByRole("button").getAttribute("data-foo")).toBe("bar");
    });
  });

  describe("Header", () => {
    it("renders custom header when props.header provided", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          header={<div data-testid="custom-header">Custom header</div>}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByTestId("custom-header")).toBeInTheDocument());
      expect(screen.getByText("Custom header")).toBeInTheDocument();
    });
  });

  describe("searchFilter with empty query", () => {
    it("calls custom searchFilter even with empty query when searchFilter provided", async () => {
      const searchFilter = mock(() => true);
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          searchable={true}
          searchFilter={searchFilter}
        />,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(searchFilter).toHaveBeenCalled());
    });
  });

  describe("onChange when disabled", () => {
    it("does not call onChange when selecting and component is disabled", async () => {
      const onChange = mock();
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" disabled={true} onChange={onChange} />);
      const trigger = screen.getByRole("button");
      expect(trigger).toBeDisabled();
    });
  });

  describe("per-option disabled", () => {
    const options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Gamma", disabled: true },
      { value: "d", label: "Delta" },
    ];

    it("blocks one disabled option among many and keeps the others pickable", async () => {
      const onChange = mock();
      render(
        <Select options={[options[0], options[1], options[3]] as any} multiple onChange={onChange} dataTestid="s" />,
      );

      fireEvent.click(screen.getByTestId("s"));
      await waitFor(() => expect(screen.getByTestId("select-option-b")).toBeInTheDocument());
      expect(screen.getByTestId("select-option-b")).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(screen.getByTestId("select-option-b"));
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId("select-option-a"));
      expect(onChange).toHaveBeenLastCalledWith(["a"]);
    });

    it("blocks several disabled options and keeps the others pickable", async () => {
      const onChange = mock();
      render(<Select options={options as any} multiple onChange={onChange} dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      await waitFor(() => expect(screen.getByTestId("select-option-c")).toBeInTheDocument());
      fireEvent.click(screen.getByTestId("select-option-b"));
      fireEvent.click(screen.getByTestId("select-option-c"));
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByTestId("select-option-a")).toHaveAttribute("aria-disabled", "false");
      fireEvent.click(screen.getByTestId("select-option-d"));
      expect(onChange).toHaveBeenLastCalledWith(["d"]);
    });
  });

  describe("list slots", () => {
    const fruits = ["Apple", "Banana", "Apricot"] as any;

    it("puts listMeta at the top of the scrolling list, under the search field, aligned to the end", async () => {
      render(<Select options={fruits} searchable listMeta="3 fruits" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      const meta = await screen.findByTestId("select-list-meta");
      expect(meta).toHaveTextContent("3 fruits");
      expect(meta).toHaveClass("text-end");
      const search = screen.getByTestId("select-search-field");
      const list = screen.getByRole("listbox");
      expect(search.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(list).toContainElement(meta);
      expect(
        meta.compareDocumentPosition(screen.getAllByRole("option")[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("caps the list at listMaxHeight", async () => {
      render(<Select options={fruits} listMaxHeight={600} dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      await waitFor(() => expect(screen.getByRole("listbox").style.maxHeight).toBe("600px"));
    });

    it("accepts a CSS length for listMaxHeight", async () => {
      render(<Select options={fruits} listMaxHeight="min(600px, 50vh)" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      await waitFor(() => expect(screen.getByRole("listbox").style.maxHeight).toBe("min(600px, 50vh)"));
    });

    it("sizes the virtual list from a numeric listMaxHeight", async () => {
      const many = Array.from({ length: 50 }, (_, i) => `Item ${i}`) as any;
      render(<Select options={many} isVirtualList listMaxHeight={600} dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      expect(await screen.findByTestId("virtual-list")).toHaveAttribute("data-height", "600");
    });

    it("shows emptyLabel instead of the fixed empty text", async () => {
      render(<Select options={fruits} searchable emptyLabel="No fruit matches" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      fireEvent.change(await screen.findByTestId("select-search-field"), { target: { value: "zzz" } });
      expect(await screen.findByText("No fruit matches")).toBeInTheDocument();
      expect(screen.queryByText("No results found.")).toBeNull();
    });

    it("shows emptyLabel in a display list too", async () => {
      render(<Select options={fruits} searchable readOnly="display" emptyLabel="No fruit matches" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      fireEvent.change(await screen.findByTestId("select-search-field"), { target: { value: "zzz" } });
      expect(await screen.findByText("No fruit matches")).toBeInTheDocument();
      expect(screen.queryByRole("option")).toBeNull();
    });

    it("passes list scrolls to onListScroll", async () => {
      const onListScroll = mock();
      render(<Select options={fruits} onListScroll={onListScroll} dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      fireEvent.scroll(await screen.findByRole("listbox"));
      expect(onListScroll).toHaveBeenCalledTimes(1);
    });

    it("puts searchTestId on the search field", async () => {
      render(<Select options={fruits} searchable searchTestId="fruit-search" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      expect(await screen.findByTestId("fruit-search")).toBeInTheDocument();
    });
  });

  describe('readOnly="display"', () => {
    it("does not call onChange on a click or on Enter", async () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          value="Apple"
          multiple
          readOnly="display"
          onChange={onChange}
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      await waitFor(() => expect(screen.getByTestId("select-option-Banana")).toBeInTheDocument());
      fireEvent.click(screen.getByTestId("select-option-Banana"));
      fireEvent.keyDown(screen.getByTestId("select-option-Banana"), { key: "Enter" });
      fireEvent.keyDown(screen.getByTestId("select-popup"), { key: "Enter" });
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByTestId("select-popup")).toBeInTheDocument();
    });

    it("lists the values at full contrast with no checkbox and no selection state", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          value={["Apple"]}
          multiple
          readOnly="display"
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      const rows = await screen.findAllByRole("option");
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row).not.toHaveAttribute("aria-selected");
        expect(row).not.toHaveAttribute("aria-disabled", "true");
        expect(row).not.toHaveAttribute("data-disabled", "true");
        expect(row.querySelector('[data-disabled="true"]')).toBeNull();
      }
      expect(within(screen.getByTestId("select-popup")).queryByRole("checkbox")).toBeNull();
      expect(rows[0]).toHaveTextContent("Apple");
      expect(within(rows[0]).getByTestId("select-option-label")).toBeInTheDocument();
    });

    it("shows renderSelected in the trigger", () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          value={["Apple", "Banana"]}
          multiple
          readOnly="display"
          renderSelected={(selected) => (
            <span data-testid="summary">{`${selected?.[0]} +${(selected?.length ?? 1) - 1}`}</span>
          )}
          dataTestid="readonly-select"
        />,
      );

      expect(within(screen.getByTestId("readonly-select")).getByTestId("summary")).toHaveTextContent("Apple +1");
    });

    it("draws a per-option renderer in read-only rows", async () => {
      render(
        <Select
          options={[{ value: "py", label: "Python", status: "Verified" }] as any}
          readOnly="display"
          optionRenderer={({ option }: any) => (
            <span>
              {option.label} <em>{option.status}</em>
            </span>
          )}
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      expect(await screen.findByRole("option")).toHaveTextContent("Python Verified");
    });

    it("makes the list a tab stop that scrolls with the keyboard", async () => {
      render(<Select options={["Apple", "Banana"] as any} readOnly="display" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      const list = await screen.findByRole("listbox");
      expect(list).toHaveAttribute("tabindex", "0");

      fireEvent.keyDown(list, { key: "ArrowDown" });
      expect(list.scrollTop).toBeGreaterThan(0);
      fireEvent.keyDown(list, { key: "Home" });
      expect(list.scrollTop).toBe(0);
    });

    it("scrolls the list with the arrows from the search field", async () => {
      render(<Select options={["Apple", "Banana"] as any} searchable readOnly="display" dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      const list = await screen.findByRole("listbox");
      const search = screen.getByTestId("select-search-field");
      expect(search).toHaveAttribute("aria-label", "Search");

      fireEvent.keyDown(search, { key: "ArrowDown" });
      expect(list.scrollTop).toBeGreaterThan(0);
      fireEvent.keyDown(search, { key: "Home" });
      expect(list.scrollTop).toBe(0);
    });

    it("keeps the list out of the tab order outside display mode", async () => {
      render(<Select options={["Apple", "Banana"] as any} dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      expect(await screen.findByRole("listbox")).toHaveAttribute("tabindex", "-1");
    });

    it("keeps dimmed rows and selection state for plain readOnly", async () => {
      render(<Select options={["Apple", "Banana"] as any} value={["Apple"]} multiple readOnly dataTestid="s" />);

      fireEvent.click(screen.getByTestId("s"));
      const row = await screen.findByTestId("select-option-Apple");
      expect(row).toHaveAttribute("aria-disabled", "true");
      expect(within(row).getByRole("checkbox")).toBeChecked();
    });
  });

  describe("readOnly", () => {
    const groupedOptions = [
      { key: "id", title: "ID", value: "id" },
      { key: "agreement", title: "Agreement", value: "agreement", group: "Agreement" },
      { key: "dim_1", title: "Dimension 1", value: "dim_1", group: "Agreement" },
    ];

    it("keeps the trigger enabled so the dropdown can open", async () => {
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          value="Apple"
          readOnly
          dataTestid="readonly-select"
        />,
      );

      const trigger = screen.getByTestId("readonly-select");
      expect(trigger).not.toBeDisabled();
      fireEvent.click(trigger);
      await waitFor(() => expect(screen.getByTestId("select-popup")).toBeInTheDocument());
    });

    it("does not call onChange when an option is clicked", async () => {
      const onChange = mock();
      render(
        <Select
          options={["Apple", "Banana"] as any}
          placeholder="Select"
          value="Apple"
          multiple
          readOnly
          onChange={onChange}
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      await waitFor(() => expect(screen.getByTestId("select-option-Banana")).toBeInTheDocument());
      fireEvent.click(screen.getByTestId("select-option-Banana"));
      expect(onChange).not.toHaveBeenCalled();
    });

    it("keeps search enabled while blocking selection", async () => {
      const onSearch = mock();
      render(
        <Select
          options={["Apple", "Banana", "Apricot"] as any}
          placeholder="Select"
          value={["Apple"]}
          multiple
          searchable
          readOnly
          onSearch={onSearch}
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      const searchInput = await screen.findByTestId("select-search-field");
      expect(searchInput).not.toBeDisabled();
      fireEvent.change(searchInput, { target: { value: "Ap" } });
      await waitFor(() => expect(onSearch).toHaveBeenCalledWith("Ap"));
    });

    it("hides group All/None actions when readOnly", async () => {
      render(
        <Select
          options={groupedOptions as any}
          placeholder="Select"
          value={["id", "agreement"]}
          multiple
          groupBy="group"
          showGroupActions
          readOnly
          dataTestid="readonly-select"
        />,
      );

      fireEvent.click(screen.getByTestId("readonly-select"));
      await waitFor(() => expect(screen.getByTestId("select-option-dim_1")).toBeInTheDocument());
      expect(screen.queryByRole("button", { name: "All" })).toBeNull();
      expect(screen.queryByRole("button", { name: "None" })).toBeNull();
    });

    it("shows group All/None actions when editable", async () => {
      render(
        <Select
          options={groupedOptions as any}
          placeholder="Select"
          value={["id", "agreement"]}
          multiple
          groupBy="group"
          showGroupActions
          dataTestid="editable-select"
        />,
      );

      fireEvent.click(screen.getByTestId("editable-select"));
      await waitFor(() => expect(screen.getByTestId("select-option-dim_1")).toBeInTheDocument());
      expect(screen.getAllByRole("button", { name: "All" }).length).toBeGreaterThan(0);
      expect(screen.getAllByRole("button", { name: "None" }).length).toBeGreaterThan(0);
    });
  });

  describe("Native select and form", () => {
    it("renders hidden native select with name and value for form submission", async () => {
      render(<Select options={["Apple", "Banana"] as any} placeholder="Select" name="fruit" />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByText("Apple")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Apple"));
      const nativeSelect = document.querySelector("select");
      expect(nativeSelect).toBeInTheDocument();
      expect(nativeSelect?.getAttribute("name")).toBe("fruit");
    });
  });
});

describe("Select requireApply", () => {
  const fruits = ["Apple", "Banana", "Cherry"] as any;

  const openSelect = async () => {
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.getByTestId("select-popup")).toBeInTheDocument());
  };

  const isChecked = (value: string) =>
    (within(screen.getByTestId(`select-option-${value}`)).getByRole("checkbox") as HTMLInputElement).checked;

  it("keeps picks pending and commits them once on Apply, then closes", async () => {
    const onChange = mock();
    render(<Select options={fruits} multiple requireApply value={[]} onChange={onChange} placeholder="Fruits" />);
    await openSelect();

    fireEvent.click(screen.getByText("Apple"));
    fireEvent.click(screen.getByText("Cherry"));
    expect(onChange).not.toHaveBeenCalled();
    expect(isChecked("Apple")).toBe(true);
    expect(isChecked("Cherry")).toBe(true);

    fireEvent.click(screen.getByTestId("select-apply"));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(["Apple", "Cherry"]);
    await waitFor(() => expect(screen.queryByTestId("select-popup")).not.toBeInTheDocument());
  });

  it("disables Apply until the pending picks differ from the value", async () => {
    render(<Select options={fruits} multiple requireApply value={["Banana"]} onChange={mock()} placeholder="Fruits" />);
    await openSelect();

    const apply = screen.getByTestId("select-apply");
    expect(apply).toBeDisabled();

    fireEvent.click(screen.getByTestId("select-option-Apple"));
    expect(apply).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("select-option-Apple"));
    expect(apply).toBeDisabled();
  });

  it("discards pending picks when it closes without Apply", async () => {
    const onChange = mock();
    render(
      <div data-testid="scroller">
        <Select options={fruits} multiple requireApply value={["Banana"]} onChange={onChange} placeholder="Fruits" />
      </div>,
    );
    await openSelect();
    fireEvent.click(screen.getByText("Apple"));
    expect(isChecked("Apple")).toBe(true);

    fireEvent.scroll(screen.getByTestId("scroller"));
    await waitFor(() => expect(screen.queryByTestId("select-popup")).not.toBeInTheDocument());

    await openSelect();
    expect(isChecked("Apple")).toBe(false);
    expect(isChecked("Banana")).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("calls onOpen and onClose, and onClose after Apply", async () => {
    const onOpen = mock();
    const onClose = mock();
    render(
      <Select
        options={fruits}
        multiple
        requireApply
        value={[]}
        onChange={mock()}
        onOpen={onOpen}
        onClose={onClose}
        placeholder="Fruits"
      />,
    );
    await openSelect();
    expect(onOpen).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Apple"));
    fireEvent.click(screen.getByTestId("select-apply"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("keeps the caller's footer next to Apply and prefixes the Apply test id with dataTestid", async () => {
    render(
      <Select
        options={fruits}
        multiple
        requireApply
        value={[]}
        onChange={mock()}
        dataTestid="roles"
        footer={<span data-testid="custom-footer">Footer</span>}
        placeholder="Fruits"
      />,
    );
    await openSelect();
    expect(screen.getByTestId("custom-footer")).toBeInTheDocument();
    expect(screen.getByTestId("roles-apply")).toBeInTheDocument();
  });

  it("works uncontrolled from defaultValue", async () => {
    const onChange = mock();
    render(<Select options={fruits} multiple requireApply defaultValue={["Banana"]} onChange={onChange} />);
    await openSelect();
    expect(isChecked("Banana")).toBe(true);

    fireEvent.click(screen.getByText("Cherry"));
    fireEvent.click(screen.getByTestId("select-apply"));
    expect(onChange).toHaveBeenCalledWith(["Banana", "Cherry"]);

    await waitFor(() => expect(screen.queryByTestId("select-popup")).not.toBeInTheDocument());
    await openSelect();
    expect(isChecked("Cherry")).toBe(true);
  });

  it("is ignored without multiple: a single select still commits on click", async () => {
    const onChange = mock();
    render(<Select options={fruits} requireApply onChange={onChange} placeholder="Fruit" />);
    await openSelect();
    expect(screen.queryByTestId("select-apply")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Banana"));
    expect(onChange).toHaveBeenCalledWith("Banana");
  });
});

describe("Select label", () => {
  // The label, description and Required badge come from Field, like every other control.
  it("draws its label through Field and points it at the trigger", () => {
    render(
      <Select label="Workspace" description="Where the project lives" required options={["a", "b"]} dataTestid="ws" />,
    );

    const trigger = screen.getByTestId("ws");
    expect(screen.getByLabelText(/Workspace/)).toBe(trigger);
    expect(trigger.getAttribute("aria-describedby")).toBe(`${trigger.id}-description`);
    expect(document.getElementById(`${trigger.id}-description`)?.textContent).toBe("Where the project lives");
    expect(screen.getByText("Required")).toBeInTheDocument();
  });

  it("renders the trigger alone without a label", () => {
    const { container } = render(<Select options={["a"]} dataTestid="bare" />);

    expect(container.querySelector("label")).toBeNull();
    expect(screen.getByTestId("bare").getAttribute("aria-describedby")).toBeNull();
  });
});

describe("Select trigger", () => {
  it("opens from the element given as trigger, in place of its own button", () => {
    render(
      <Select
        options={["Apple", "Banana"]}
        readOnly="display"
        trigger={<button type="button">+2</button>}
        dataTestid="own-trigger"
      />,
    );

    expect(screen.queryByTestId("own-trigger")).toBeNull();
    const trigger = screen.getByRole("button", { name: "+2" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByTestId("select-popup")).getAllByRole("option")).toHaveLength(2);
  });
});
