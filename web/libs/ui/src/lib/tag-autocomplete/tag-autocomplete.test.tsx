import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { TagAutocomplete } from "./tag-autocomplete";

const input = () => screen.getByTestId("tag-autocomplete-input");

describe("TagAutocomplete", () => {
  it("keeps typed text in the field on blur by default", () => {
    const onChange = mock();
    render(<TagAutocomplete options={[]} value={[]} onChange={onChange} allowCreate />);

    fireEvent.change(input(), { target: { value: "alpha" } });
    fireEvent.blur(input());

    expect(onChange).not.toHaveBeenCalled();
  });

  it("with commitOnBlur, turns the typed text into tags when the field loses focus", () => {
    const onChange = mock();
    render(
      <TagAutocomplete
        options={[]}
        value={["one"]}
        onChange={onChange}
        allowCreate
        commitOnBlur
        separators={[",", " ", ";"]}
      />,
    );

    fireEvent.change(input(), { target: { value: "a.com b.com;one" } });
    fireEvent.blur(input());

    expect(onChange).toHaveBeenCalledWith(["one", "a.com", "b.com"]);
    expect(input()).toHaveValue("");
  });

  it("with commitOnBlur, keeps the typed text as a tag when a click outside closes the list first", async () => {
    const onChange = mock();
    render(<TagAutocomplete options={[]} value={[]} onChange={onChange} allowCreate commitOnBlur />);

    fireEvent.change(input(), { target: { value: "smoke" } });
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.blur(input());

    expect(onChange).toHaveBeenCalledWith(["smoke"]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("with commitOnBlur but without allowCreate, leaves the text alone", () => {
    const onChange = mock();
    render(<TagAutocomplete options={[]} value={[]} onChange={onChange} commitOnBlur />);

    fireEvent.change(input(), { target: { value: "alpha" } });
    fireEvent.blur(input());

    expect(onChange).not.toHaveBeenCalled();
  });

  it("splits pasted text on the separators", () => {
    const onChange = mock();
    render(<TagAutocomplete options={[]} value={[]} onChange={onChange} allowCreate separators={[";"]} />);

    fireEvent.paste(input(), { clipboardData: { getData: () => "x; y;x" } });

    expect(onChange).toHaveBeenCalledWith(["x", "y"]);
  });

  it("ends a tag on a separator key", () => {
    const onChange = mock();
    render(<TagAutocomplete options={[]} value={[]} onChange={onChange} allowCreate separators={[";"]} />);

    fireEvent.change(input(), { target: { value: "gamma" } });
    fireEvent.keyDown(input(), { key: ";" });

    expect(onChange).toHaveBeenCalledWith(["gamma"]);
  });
});
