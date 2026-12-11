import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SDKProvider } from "../../../providers/SDKProvider";
import { Annotators, REVIEW_BADGES, toStackUser } from "./Annotators";

const entry = (id, extra = {}) => ({
  user: { id, firstName: `User${id}`, lastName: "Example", email: `user${id}@example.com` },
  annotated: true,
  review: null,
  ...extra,
});
const entries = (n) => Array.from({ length: n }, (_, i) => entry(i + 1));

const makeSdk = (handlers = {}) => ({
  invoke: mock((name, ...args) => handlers[name]?.(...args)),
  hasHandler: (name) => name in handlers,
});

const renderCell = ({ value, alias = "annotators", task = {}, sdk = makeSdk() }) => {
  render(
    <SDKProvider sdk={sdk}>
      <div data-testid="row" onClick={sdk.rowClick}>
        <Annotators value={value} column={{ alias }} original={{ id: 7, ...task }} />
      </div>
    </SDKProvider>,
  );
  return sdk;
};

beforeEach(() => {
  window.APP_SETTINGS = { billing: { enterprise: true } };
});

describe("Annotators review badges", () => {
  it("keeps the review colours: kale accepted, persimmon rejected", () => {
    expect(REVIEW_BADGES.accepted.variant).toBe("kale");
    expect(REVIEW_BADGES.rejected.variant).toBe("persimmon");
  });

  it("draws fixed annotations in grape, never canteloupe", () => {
    expect(REVIEW_BADGES.fixed.variant).toBe("grape");
  });

  it("labels every badge for screen readers", () => {
    for (const badge of Object.values(REVIEW_BADGES)) expect(badge.label).toBeTruthy();
  });
});

describe("Annotators cell", () => {
  const slots = () => document.querySelectorAll("div[class$='annotators__item']:not([class*=' '])");

  it("draws one slot per person with the class automation counts", () => {
    renderCell({ value: entries(3), task: { annotators_count: 3 } });

    expect(slots()).toHaveLength(3);
    expect(screen.queryByTestId("avatar-stack-overflow")).not.toBeInTheDocument();
  });

  it("shows the review badge and fades who has not annotated", () => {
    renderCell({
      value: [entry(1, { review: "accepted" }), entry(2, { annotated: false })],
      task: { annotators_count: 2 },
    });

    expect(within(slots()[0]).getByLabelText("Accepted review")).toBeInTheDocument();
    expect(within(slots()[1]).queryByLabelText("Accepted review")).not.toBeInTheDocument();
    expect(within(slots()[1]).getByTestId("userpic").className).toMatch(/faded/);
  });

  it("opens the person's stats on an avatar click without clicking the row", () => {
    const sdk = makeSdk();
    sdk.rowClick = mock();
    const value = entries(2);
    renderCell({ value, task: { annotators_count: 2 }, sdk });

    fireEvent.click(slots()[1]);

    const call = sdk.invoke.mock.calls.find(([name]) => name === "userCellClick");
    expect(call[2]).toBe("annotators");
    expect(call[3]).toMatchObject({ id: 7 });
    expect(call[4]).toBe(value[1].user);
    expect(call[5]).toBe(false);
    expect(sdk.rowClick).not.toHaveBeenCalled();
  });

  it("asks for no stats on comment authors", () => {
    const sdk = renderCell({ value: entries(1), alias: "comment_authors", task: { comment_authors_count: 1 } });

    fireEvent.click(slots()[0]);
    expect(sdk.invoke.mock.calls.find(([name]) => name === "userCellClick")[5]).toBe(true);
  });

  it("counts the people the task has beyond the ones it lists, per column", () => {
    renderCell({ value: entries(2), alias: "reviewers", task: { reviewers_count: 9, annotators_count: 2 } });

    expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+8");
  });

  it("opens the full list from +N, loading everyone from the host", async () => {
    const everyone = Array.from({ length: 12 }, (_, i) => ({
      user_id: i + 1,
      first_name: `User${i + 1}`,
      last_name: "Example",
      annotated: true,
      review: i === 11 ? "rejected" : null,
    }));
    const sdk = makeSdk({ userCellLoadAll: (_alias, _task, resolve) => resolve(everyone) });
    sdk.rowClick = mock();
    renderCell({ value: entries(10), task: { annotators_count: 12 }, sdk });

    fireEvent.click(screen.getByRole("button", { name: "Show all 12 people" }));
    const list = screen.getByTestId("select-popup");
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(12));

    expect(within(list).getByText("User12 Example")).toBeInTheDocument();
    expect(within(list).getByLabelText("Rejected review")).toBeInTheDocument();
    const call = sdk.invoke.mock.calls.find(([name]) => name === "userCellLoadAll");
    expect(call[1]).toBe("annotators");
    expect(call[2]).toMatchObject({ id: 7 });
    expect(sdk.rowClick).not.toHaveBeenCalled();
  });

  it("lists what it has when the host cannot load more", () => {
    renderCell({ value: entries(10), task: { annotators_count: 12 } });

    fireEvent.click(screen.getByRole("button", { name: "Show all 12 people" }));
    const list = screen.getByTestId("select-popup");
    expect(within(list).getAllByRole("option")).toHaveLength(10);
    expect(within(list).getByText("+2 more")).toBeInTheDocument();
  });

  it("names a person as before: full name, then email", () => {
    expect(toStackUser({ id: 1, firstName: "Jane", lastName: "Doe", email: "jane@example.com" }).displayName).toBe(
      "Jane Doe",
    );
    expect(toStackUser({ user: { id: 2, fullName: "Annotator", email: "" } }).displayName).toBe("Annotator");
    expect(toStackUser({ id: 3, email: "only@example.com" }).displayName).toBeUndefined();
  });
});
