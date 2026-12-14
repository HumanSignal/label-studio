import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Pagination } from "./Pagination";

// The Select's list scrolls its active option into view; jsdom has no layout.
Element.prototype.scrollIntoView ??= () => {};

describe("Pagination page size", () => {
  it("loads the first page with the size picked", async () => {
    localStorage.clear();
    const onPageLoad = mock(async () => {});
    render(
      <Pagination
        name="dm-test"
        page={1}
        pageSize={30}
        totalItems={200}
        pageSizeOptions={[30, 50, 100]}
        onPageLoad={onPageLoad}
      />,
    );

    fireEvent.click(screen.getByLabelText("Page size"));
    fireEvent.click(await screen.findByText("50 per page"));

    await waitFor(() => expect(onPageLoad).toHaveBeenCalledWith(1, 50));
    expect(localStorage.getItem("pages:dm-test")).toBe("50");
  });
});
