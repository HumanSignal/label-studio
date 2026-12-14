import { render, screen } from "@testing-library/react";
import { Provider } from "mobx-react";
import { Spinner } from "../Spinner";

const CustomSpinner = ({ size }) => <div data-testid="custom-spinner" data-size={size} />;

const renderWith = (SDK, props) =>
  render(
    <Provider store={{ SDK }}>
      <Spinner {...props} />
    </Provider>,
  );

describe("Data Manager Spinner with an embedder spinner", () => {
  const SDK = { spinner: CustomSpinner, spinnerSize: { small: 12, middle: 40, large: 96 } };

  it.each([
    [undefined, "40"],
    ["middle", "40"],
    ["medium", "40"],
    ["small", "12"],
    ["large", "96"],
  ])("size %s reads the SDK size %s", (size, px) => {
    renderWith(SDK, { size });
    expect(screen.getByTestId("custom-spinner").getAttribute("data-size")).toBe(px);
  });

  it("centres the embedder spinner in its parent when fill is set", () => {
    renderWith(SDK, { fill: true, className: "extra" });
    const wrapper = screen.getByTestId("custom-spinner").parentElement.parentElement;
    expect(wrapper.className).toContain("justify-center");
    expect(wrapper.className).toContain("items-center");
    expect(wrapper.className).toContain("extra");
  });
});

describe("Data Manager Spinner without an embedder spinner", () => {
  it("renders the design-system spinner", () => {
    renderWith(undefined, { size: "large" });
    expect(screen.getByTestId("spinner")).toBeInTheDocument();
  });
});
