import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Toast, ToastProvider, ToastType, ToastViewport } from "./toast";

function renderToast(props: Partial<Parameters<typeof Toast>[0]> = {}) {
  return render(
    <ToastProvider>
      <Toast open closeable duration={600000} type={ToastType.info} {...props}>
        Image loaded without CORS
      </Toast>
      <ToastViewport />
    </ToastProvider>,
  );
}

describe("Toast", () => {
  it("renders the close control as a small design-system Button, not a stretched div", () => {
    renderToast();

    const close = screen.getByRole("button", { name: "Close" });
    expect(close.tagName).toBe("BUTTON");
    expect(close).toHaveAttribute("data-look", "ghost");
    expect(close.className).toContain("size-small");
    // No explicit icon size: the Button sizes its lone icon (16px at size small).
    expect(close.querySelector("svg")).toHaveAttribute("width", "1em");
  });

  it("calls onClose when the close button is clicked", () => {
    const onClose = jest.fn();
    renderToast({ onClose });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders no close button when the toast is not closeable", () => {
    renderToast({ closeable: false });

    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });
});
