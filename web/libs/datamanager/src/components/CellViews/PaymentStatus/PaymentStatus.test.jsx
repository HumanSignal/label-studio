import { fireEvent, render, screen, within } from "@testing-library/react";
import { PaymentStatus, payeeName } from "./PaymentStatus";

const line = (id, status = "approved", work_type = "annotation") => ({
  user_id: id,
  email: `user${id}@example.com`,
  first_name: `User${id}`,
  last_name: "Example",
  status,
  work_type,
});

describe("PaymentStatus cell", () => {
  const slots = () => document.querySelectorAll("div[class$='payment-status__item']:not([class*=' '])");

  it("renders nothing without payment lines", () => {
    const { container } = render(<PaymentStatus value={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws one avatar per person with the most advanced status as the badge", () => {
    render(<PaymentStatus value={[line(1, "approved"), line(1, "paid", "review"), line(2, "in_payout")]} />);

    expect(slots()).toHaveLength(2);
    expect(within(slots()[0]).getByLabelText("Ready for payment")).toBeInTheDocument();
    expect(within(slots()[1]).getByLabelText("In batch")).toBeInTheDocument();
  });

  it("shows four people and opens everyone from +N without clicking the row", () => {
    const rowClick = mock();
    render(
      <div onClick={rowClick}>
        <PaymentStatus value={Array.from({ length: 7 }, (_, i) => line(i + 1, i === 6 ? "paid" : "approved"))} />
      </div>,
    );

    expect(slots()).toHaveLength(5);
    expect(screen.getByTestId("avatar-stack-overflow")).toHaveTextContent("+3");

    fireEvent.click(screen.getByRole("button", { name: "Show all 7 people" }));
    const list = screen.getByTestId("select-popup");
    expect(within(list).getAllByRole("option")).toHaveLength(7);
    expect(within(list).getByText("User7 Example")).toBeInTheDocument();
    expect(within(list).getByLabelText("Paid")).toBeInTheDocument();
    expect(rowClick).not.toHaveBeenCalled();
  });
});

describe("payeeName", () => {
  it("falls back from the name to the username, the email and the id", () => {
    expect(payeeName({ user_id: 1, first_name: "Ada", last_name: "Lovelace", username: "ada" })).toBe("Ada Lovelace");
    expect(payeeName({ user_id: 2, username: "grace", email: "g@example.com" })).toBe("grace");
    expect(payeeName({ user_id: 3, email: "a@example.com" })).toBe("a@example.com");
    expect(payeeName({ user_id: 4 })).toBe("User 4");
  });
});
