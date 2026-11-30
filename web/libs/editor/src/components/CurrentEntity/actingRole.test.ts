import { actingRoleLabel } from "./actingRole";

describe("actingRoleLabel", () => {
  it.each([
    ["AN", "Acting as Annotator"],
    ["RE", "Acting as Reviewer"],
    ["MA", "Acting as Manager"],
    ["AD", "Acting as Administrator"],
  ])("maps %s", (code, label) => {
    expect(actingRoleLabel(code)).toBe(label);
  });

  it.each([null, undefined, "", "ZZ"])("returns null for %p", (code) => {
    expect(actingRoleLabel(code as string | null | undefined)).toBeNull();
  });
});
