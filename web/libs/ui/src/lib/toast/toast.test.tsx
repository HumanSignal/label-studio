import { act, fireEvent, render, screen } from "@testing-library/react";
import { useContext } from "react";
import "@testing-library/jest-dom";
import { Toast, ToastContext, ToastProvider, ToastType, ToastViewport } from "./toast";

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

describe("ToastProvider", () => {
  // Consumers put `toast` in hook dependencies (the app's API error handler, and through it `callApi`).
  // A new context object on every show/dismiss re-runs their effects, e.g. reloading a settings page on save.
  it("keeps the same context value when a toast is shown and dismissed", () => {
    const seen: unknown[] = [];
    const Probe = () => {
      seen.push(useContext(ToastContext));
      return null;
    };

    render(
      <ToastProvider>
        <Probe />
        <ToastViewport />
      </ToastProvider>,
    );
    const initial = seen[seen.length - 1] as { show: (args: { message: string }) => string; dismiss: () => void };

    act(() => {
      initial.show({ message: "Settings saved successfully" });
    });
    expect(screen.getByText("Settings saved successfully")).toBeInTheDocument();

    act(() => {
      initial.dismiss();
    });

    expect(seen.every((value) => value === initial)).toBe(true);
  });
});
