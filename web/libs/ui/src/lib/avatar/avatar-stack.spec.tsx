import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AvatarStack } from "./avatar-stack";

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, first_name: `User${i + 1}`, last_name: "Example" }));

const stack = (testId = "stack") => screen.getByTestId(testId);
const items = () => stack().querySelectorAll(":scope > .lsf-userpics__userpic");

describe("AvatarStack", () => {
  it("shows every avatar and no tile when the people fit", () => {
    render(<AvatarStack users={people(3)} max={4} data-testid="stack" />);

    expect(items()).toHaveLength(3);
    expect(screen.queryByTestId("avatar-stack-overflow")).not.toBeInTheDocument();
  });

  it("keeps a slot for the +N tile and counts the rest", () => {
    render(<AvatarStack users={people(7)} max={4} data-testid="stack" />);

    expect(items()).toHaveLength(4);
    expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+4");
  });

  it("draws max avatars plus the tile when inclusive", () => {
    render(<AvatarStack users={people(7)} max={4} inclusive data-testid="stack" />);

    expect(items()).toHaveLength(5);
    expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+3");
  });

  it("counts from the total when the list is partial", () => {
    render(<AvatarStack users={people(2)} count={10} max={4} data-testid="stack" />);

    expect(items()).toHaveLength(3);
    expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+8");
  });

  it("keeps the first person first in the DOM", () => {
    render(<AvatarStack users={people(3)} data-testid="stack" />);

    const initials = Array.from(items()).map((item) => item.textContent);
    expect(initials).toEqual(["UE", "UE", "UE"]);
    expect(within(items()[0] as HTMLElement).getByAltText("USER1 EXAMPLE")).toBeInTheDocument();
  });

  it("emits exactly the class attributes automation matches, with the overlay modifier only when overlapping", () => {
    const { rerender } = render(<AvatarStack users={people(7)} overlap data-testid="stack" />);
    expect(stack().getAttribute("class")).toBe("lsf-userpics lsf-userpics_overlay");
    for (const item of Array.from(items())) expect(item.getAttribute("class")).toBe("lsf-userpics__userpic");

    rerender(<AvatarStack users={people(2)} data-testid="stack" />);
    expect(stack().getAttribute("class")).toBe("lsf-userpics");
  });

  it("gives the +N tile the same item class as every avatar so the overlap is uniform", () => {
    render(<AvatarStack users={people(7)} overlap data-testid="stack" />);

    const classes = Array.from(items()).map((item) => item.className);
    expect(new Set(classes.map((c) => c.replace(/\s+/g, " ").trim())).size).toBe(1);
    expect(screen.getByTestId("avatar-stack-overflow")).toHaveClass("lsf-userpics__userpic");
  });

  it("paints each avatar over the next, the +N tile included, so every one is cut on one side only", () => {
    render(<AvatarStack users={people(7)} overlap data-testid="stack" />);

    const layers = Array.from(items()).map((item) =>
      Number((item as HTMLElement).style.getPropertyValue("--avatar-stack-layer")),
    );
    expect(layers).toEqual([...layers].sort((a, b) => b - a));
    expect(new Set(layers).size).toBe(layers.length);
  });

  it("renders the tile as a button that calls back when asked", () => {
    const onOverflowClick = mock();
    render(<AvatarStack users={people(7)} onOverflowClick={onOverflowClick} data-testid="stack" />);

    const tile = screen.getByRole("button", { name: "Show all 7 people" });
    fireEvent.click(tile);
    expect(onOverflowClick).toHaveBeenCalledTimes(1);
  });

  it("opens the list of everyone from the tile, with a total and the names", () => {
    render(<AvatarStack users={people(7)} overflow="list" countLabel={(n) => `${n} members`} data-testid="stack" />);

    fireEvent.click(screen.getByRole("button", { name: "Show all 7 people" }));

    const list = screen.getByTestId("select-popup");
    expect(within(list).getByText("7 members")).toBeInTheDocument();
    expect(within(list).getAllByRole("option")).toHaveLength(7);
    expect(within(list).getByText("User7 Example")).toBeInTheDocument();
    expect(within(list).queryByTestId("avatar-stack-search")).not.toBeInTheDocument();
  });

  it("draws the list as a read-only Select, so its rows match every other list", () => {
    render(<AvatarStack users={people(7)} overflow="list" data-testid="stack" />);

    const tile = screen.getByRole("button", { name: "Show all 7 people" });
    fireEvent.click(tile);

    expect(tile).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("select-popup")).toHaveClass("lsf-avatar-stack-list");
    expect(screen.getByTestId("select-list-meta")).toHaveTextContent("7 people");
  });

  it("adds a search to the list past the threshold and filters by name", () => {
    render(<AvatarStack users={people(12)} overflow="list" data-testid="stack" />);

    fireEvent.click(screen.getByRole("button", { name: "Show all 12 people" }));
    const list = screen.getByTestId("select-popup");
    const search = within(list).getByTestId("avatar-stack-search");

    fireEvent.change(search, { target: { value: "user1" } });
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(list).getByText("4 of 12")).toBeInTheDocument();
  });

  it("tells how many are not in the list when it is partial", () => {
    render(<AvatarStack users={people(3)} count={9} overflow="list" data-testid="stack" />);

    fireEvent.click(screen.getByRole("button", { name: "Show all 9 people" }));
    const list = screen.getByTestId("select-popup");
    expect(within(list).getAllByRole("option")).toHaveLength(3);
    expect(within(list).getByText("+6 more")).toBeInTheDocument();
  });

  it("puts another class on every slot when automation reads that one", () => {
    render(<AvatarStack users={people(7)} itemClassName="lsf-annotators__item" data-testid="stack" />);

    const slots = Array.from(stack().children);
    expect(slots).toHaveLength(4);
    for (const slot of slots) expect(slot.getAttribute("class")).toBe("lsf-annotators__item");
  });

  it("keeps people apart when one person is in the list twice", () => {
    const twice = [...people(2), { ...people(1)[0] }];
    const error = spyOn(console, "error").mockImplementation(() => {});
    render(<AvatarStack users={twice} data-testid="stack" />);

    expect(items()).toHaveLength(3);
    expect(error.mock.calls.filter(([message]) => String(message).includes("same key"))).toHaveLength(0);
    error.mockRestore();
  });

  it("calls back with the person when an avatar is clicked or activated by keyboard", () => {
    const onAvatarClick = mock();
    render(<AvatarStack users={people(3)} onAvatarClick={onAvatarClick} data-testid="stack" />);

    const second = screen.getByRole("button", { name: "User2 Example" });
    fireEvent.click(second);
    fireEvent.keyDown(second, { key: "Enter" });
    expect(onAvatarClick).toHaveBeenCalledTimes(2);
    expect(onAvatarClick.mock.calls[0][0]).toMatchObject({ id: 2 });
    expect(onAvatarClick.mock.calls[0][1]).toBe(1);
  });

  it("draws the badge and the faded state of each person in the list too", () => {
    render(
      <AvatarStack
        users={people(6)}
        overflow="list"
        getAvatarProps={(user) => (user.id === 6 ? { faded: true, badge: { variant: "kale", label: "Accepted" } } : {})}
        data-testid="stack"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show all 6 people" }));
    const rows = within(screen.getByTestId("select-popup")).getAllByRole("option");
    expect(within(rows[5]).getByLabelText("Accepted")).toBeInTheDocument();
    expect(within(rows[0]).queryByLabelText("Accepted")).not.toBeInTheDocument();
  });

  describe("partial list with loadUsers", () => {
    it("loads everyone when the list opens, once", async () => {
      const loadUsers = mock(() => Promise.resolve(people(9)));
      render(<AvatarStack users={people(3)} count={9} overflow="list" loadUsers={loadUsers} data-testid="stack" />);
      expect(loadUsers).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Show all 9 people" }));
      expect(screen.getByTestId("avatar-stack-list-loading")).toBeInTheDocument();
      const list = screen.getByTestId("select-popup");
      await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(9));
      expect(within(list).queryByText(/more$/)).not.toBeInTheDocument();

      fireEvent.keyDown(list, { key: "Escape" });
      fireEvent.click(screen.getByRole("button", { name: "Show all 9 people" }));
      await waitFor(() => expect(within(screen.getByTestId("select-popup")).getAllByRole("option")).toHaveLength(9));
      expect(loadUsers).toHaveBeenCalledTimes(1);
    });

    it("does not load when the list already holds everyone", () => {
      const loadUsers = mock(() => Promise.resolve(people(7)));
      render(<AvatarStack users={people(7)} overflow="list" loadUsers={loadUsers} data-testid="stack" />);

      fireEvent.click(screen.getByRole("button", { name: "Show all 7 people" }));
      expect(loadUsers).not.toHaveBeenCalled();
    });

    it("keeps what it has and offers a retry when loading fails", async () => {
      let fail = true;
      const loadUsers = mock(() => (fail ? Promise.reject(new Error("no")) : Promise.resolve(people(9))));
      render(<AvatarStack users={people(3)} count={9} overflow="list" loadUsers={loadUsers} data-testid="stack" />);

      fireEvent.click(screen.getByRole("button", { name: "Show all 9 people" }));
      const list = screen.getByTestId("select-popup");
      const retry = await within(list).findByRole("button", { name: "Try again" });
      expect(within(list).getAllByRole("option")).toHaveLength(3);

      fail = false;
      fireEvent.click(retry);
      await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(9));
    });
  });

  it("drops a list that arrives after the total changed", async () => {
    let finish: (users: ReturnType<typeof people>) => void = () => {};
    const slow = () => new Promise<ReturnType<typeof people>>((resolve) => (finish = resolve));
    const props = { overflow: "list" as const, "data-testid": "stack" };
    const { rerender } = render(<AvatarStack users={people(3)} count={9} loadUsers={slow} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Show all 9 people" }));

    const fast = mock(() => Promise.resolve(people(5)));
    rerender(<AvatarStack users={people(3)} count={5} loadUsers={fast} {...props} />);
    await act(async () => finish(people(9)));

    const list = screen.getByTestId("select-popup");
    expect(within(list).queryAllByRole("option").length).toBeLessThanOrEqual(5);
  });

  describe('max="auto"', () => {
    const observers: Array<() => void> = [];
    const RealResizeObserver = global.ResizeObserver;
    let width = 0;

    beforeEach(() => {
      observers.length = 0;
      global.ResizeObserver = class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
      Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
    });
    afterEach(() => {
      global.ResizeObserver = RealResizeObserver;
      delete (HTMLElement.prototype as any).clientWidth;
    });
    const resize = (next: number) => {
      width = next;
      act(() => observers.forEach((notify) => notify()));
    };

    it("shows everyone while the width is unknown", () => {
      width = 0;
      render(<AvatarStack users={people(6)} max="auto" size="large" data-testid="stack" />);

      expect(items()).toHaveLength(6);
    });

    it("draws the avatars that fit and gives the last slot to the tile", () => {
      // 28px avatars with a 4px gap: 4 slots fit in 124px.
      width = 124;
      render(<AvatarStack users={people(6)} max="auto" size="large" data-testid="stack" />);

      expect(items()).toHaveLength(4);
      expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+3");
    });

    it("follows the container as it resizes, and drops the tile when all fit", () => {
      width = 136;
      render(<AvatarStack users={people(6)} max="auto" size="large" data-testid="stack" />);

      resize(64);
      expect(items()).toHaveLength(2);
      expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+5");

      resize(400);
      expect(items()).toHaveLength(6);
      expect(screen.queryByTestId("avatar-stack-overflow")).not.toBeInTheDocument();
    });

    it("measures a stack that had nobody when it mounted", () => {
      width = 64;
      const { rerender } = render(<AvatarStack users={[]} max="auto" size="large" data-testid="stack" />);
      expect(screen.queryByTestId("stack")).not.toBeInTheDocument();

      rerender(<AvatarStack users={people(8)} max="auto" size="large" data-testid="stack" />);
      expect(items()).toHaveLength(2);
      expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+7");
    });

    it("always shows one person next to the tile, however narrow", () => {
      width = 10;
      render(<AvatarStack users={people(6)} max="auto" size="large" data-testid="stack" />);

      expect(items()).toHaveLength(2);
      expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+5");
    });
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<AvatarStack users={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
