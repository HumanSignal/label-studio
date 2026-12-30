import { describe, expect, it } from "bun:test";
import { labelStreamScopeParams } from "./labelStreamScope";

const filters = {
  conjunction: "and",
  items: [{ filter: "filter:tasks:id", operator: "greater", type: "Number", value: 10 }],
};
const tab = (selectedItems) => ({ ordering: ["-tasks:id"], selectedItems, filters });

describe("labelStreamScopeParams", () => {
  it("Label Tasks As Displayed keeps the tab's filters and ordering, not the checkboxes", () => {
    expect(labelStreamScopeParams(tab({ all: false, included: [3] }), "filtered")).toEqual({
      ordering: ["-tasks:id"],
      filters,
    });
  });

  it("Label All Tasks with nothing selected covers the whole project", () => {
    expect(labelStreamScopeParams(tab({ all: false, included: [] }), "all")).toEqual({});
  });

  it("Label All Tasks with nothing selected drops the column display types with the ordering", () => {
    const params = { ...tab({ all: false, included: [] }), columnsDisplayType: { "tasks:data.n": "Number" } };

    expect(labelStreamScopeParams(params, "all")).toEqual({});
  });

  it("Label Tasks As Displayed keeps the column display types it orders by", () => {
    const columnsDisplayType = { "tasks:data.n": "Number" };
    const params = { ...tab({ all: false, included: [] }), columnsDisplayType };

    expect(labelStreamScopeParams(params, "filtered").columnsDisplayType).toEqual(columnsDisplayType);
  });

  it("Label selected tasks keeps the selection and drops the filters", () => {
    expect(labelStreamScopeParams(tab({ all: false, included: [3, 4] }), "all")).toEqual({
      ordering: ["-tasks:id"],
      selectedItems: { all: false, included: [3, 4] },
    });
  });

  it("selecting every filtered row keeps the filters", () => {
    const params = tab({ all: true, excluded: [] });

    expect(labelStreamScopeParams(params, "all")).toEqual(params);
  });

  it("does not change the params it was given", () => {
    const params = tab({ all: false, included: [] });
    labelStreamScopeParams(params, "all");

    expect(params.filters).toBe(filters);
  });
});
