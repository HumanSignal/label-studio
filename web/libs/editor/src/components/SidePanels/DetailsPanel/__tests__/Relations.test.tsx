import { fireEvent, render, screen } from "@testing-library/react";
import * as bemModule from "../../../../utils/bem";
import * as iconsModule from "@humansignal/icons";
import * as uiModule from "@humansignal/ui";
import * as regionItemModule from "../RegionItem";
import { Relations } from "../Relations";

function createMockRelation(overrides: Record<string, unknown> = {}) {
  return {
    id: "relation-1",
    direction: "right",
    visible: true,
    showMeta: true,
    hasRelations: true,
    note: "Existing note",
    selectedValues: ["supports"],
    control: {
      choice: "single",
      children: [{ value: "supports", background: "#ffffff" }],
    },
    node1: {
      id: "region-1",
      annotation: { store: {} },
      setHighlight: mock(),
      toggleHighlight: mock(),
    },
    node2: {
      id: "region-2",
      annotation: { store: {} },
      setHighlight: mock(),
      toggleHighlight: mock(),
    },
    parent: { deleteRelation: mock() },
    rotateDirection: mock(),
    toggleMeta: mock(),
    toggleVisibility: mock(),
    toggleHighlight: mock(),
    setSelfHighlight: mock(),
    setRelations: mock(),
    setNote: mock(),
    ...overrides,
  };
}

describe("Relations", () => {
  beforeEach(() => {
    spyOn(bemModule, "cn").mockImplementation((block: string) => ({
      elem: (elem: string) => ({
        toClassName: () => `dm-${block}__${elem}`,
        mod: (_mods: Record<string, unknown>) => ({
          toClassName: () => `dm-${block}__${elem}`,
        }),
      }),
      mod: (_mods: Record<string, unknown>) => ({
        toClassName: () => `dm-${block}`,
        mix: (..._args: unknown[]) => ({ toClassName: () => `dm-${block}` }),
      }),
      toClassName: () => `dm-${block}`,
      mix: (..._args: unknown[]) => ({ toClassName: () => `dm-${block}` }),
    }));

    spyOn(iconsModule, "IconEyeClosed").mockImplementation(() => <span data-testid="icon-eye-closed" />);
    spyOn(iconsModule, "IconEyeOpened").mockImplementation(() => <span data-testid="icon-eye-opened" />);
    spyOn(iconsModule, "IconMenu").mockImplementation(() => <span data-testid="icon-menu" />);
    spyOn(iconsModule, "IconRelationBi").mockImplementation(() => <span data-testid="icon-relation-bi" />);
    spyOn(iconsModule, "IconRelationLeft").mockImplementation(() => <span data-testid="icon-relation-left" />);
    spyOn(iconsModule, "IconRelationRight").mockImplementation(() => <span data-testid="icon-relation-right" />);
    spyOn(iconsModule, "IconTrash").mockImplementation(() => <span data-testid="icon-trash" />);

    spyOn(regionItemModule, "RegionItem").mockImplementation(({ region }: any) => (
      <div data-testid="region-item">{region?.id}</div>
    ));

    spyOn(uiModule, "Button").mockImplementation(({ children, onClick, ...rest }: any) => (
      <button type="button" onClick={onClick} {...rest}>
        {children}
      </button>
    ));

    spyOn(uiModule, "Select").mockImplementation(({ onChange, options = [], value, multiple }: any) => (
      <select
        multiple={multiple}
        value={multiple ? value : (value?.[0] ?? "")}
        onChange={(event) => onChange(event.target.value)}
        data-testid="relation-label-select"
      >
        <option value="" />
        {options.map((option: any) => (
          <option key={option.value} value={option.value}>
            {option.value}
          </option>
        ))}
      </select>
    ));

    spyOn(uiModule, "TextArea").mockImplementation(({ value, onChange, ...rest }: any) => (
      <textarea value={value} onChange={onChange} {...rest} />
    ));
  });

  it("renders the note of a relation and forwards edits", () => {
    const relation = createMockRelation();
    const { container } = render(<Relations relationStore={{ orderedRelations: [relation] }} />);

    const note = screen.getByLabelText("Relation note");

    expect(note).toBeInTheDocument();
    expect(note).toHaveValue("Existing note");

    fireEvent.change(note, { target: { value: "Updated relationship note" } });
    expect(relation.setNote).toHaveBeenCalledWith("Updated relationship note");
    expect(container).toBeTruthy();
  });

  it("shows the details toggle and note even when the relation has no labels", () => {
    const relation = createMockRelation({ hasRelations: false, control: { children: [], choice: "single" } });
    render(<Relations relationStore={{ orderedRelations: [relation] }} />);

    expect(screen.getByLabelText("Hide Relation Details")).toBeInTheDocument();
    expect(screen.getByLabelText("Relation note")).toBeInTheDocument();
    expect(screen.queryByTestId("relation-label-select")).not.toBeInTheDocument();
  });
});
