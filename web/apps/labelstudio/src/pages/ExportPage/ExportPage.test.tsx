import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

globalThis.location ??= window.location;

const ApiProviderModule = await import("../../providers/ApiProvider");
const RoutesProviderModule = await import("../../providers/RoutesProvider");
const { ExportPage } = await import("./ExportPage");

const formats = [
  { name: "JSON", title: "JSON", description: "List of items in raw JSON format." },
  { name: "CSV", title: "CSV", description: "Results in a comma-separated table.", tags: ["New"] },
  { name: "COCO", title: "COCO", disabled: true },
];

describe("ExportPage", () => {
  afterEach(() => {
    cleanup();
    mock.restore();
  });

  const renderPage = (exportRaw: () => Promise<unknown>) => {
    const callApi = mock(async (method: string) => {
      if (method === "exportFormats") return formats;
      if (method === "project") return { task_number: 10 };
      if (method === "exportRaw") return exportRaw();
      return null;
    });
    spyOn(ApiProviderModule, "useAPI").mockReturnValue({ callApi, handleError: mock() } as never);
    spyOn(RoutesProviderModule, "useParams").mockReturnValue({ id: 4 } as never);
    spyOn(RoutesProviderModule, "useFixedLocation").mockReturnValue({
      pathname: "/projects/4/export",
      search: "",
    } as never);
    render(
      <MemoryRouter>
        <ExportPage />
      </MemoryRouter>,
    );
    return callApi;
  };

  it("exports the chosen format, as the old form sent it", async () => {
    const callApi = renderPage(async () => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(),
      headers: new Headers(),
    }));
    URL.createObjectURL = mock(() => "blob:x");

    await waitFor(() => expect(screen.getByRole("radio", { name: /CSV/ })).toBeInTheDocument());
    expect(screen.getByRole("radio", { name: /COCO/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /CSV/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export data" }));

    await waitFor(() => expect(callApi).toHaveBeenCalledWith("exportRaw", { params: { pk: 4, exportType: "CSV" } }));
  });

  it("shows the timeout guidance when the export times out", async () => {
    renderPage(async () => ({ ok: false, status: 504 }));

    await waitFor(() => expect(screen.getByRole("radio", { name: /JSON/ })).toBeChecked());
    fireEvent.click(screen.getByRole("button", { name: "Export data" }));

    expect(await screen.findByText("Export timed out")).toBeInTheDocument();
    expect(screen.getByText("label-studio export 4 JSON --export-path=<output-path>")).toBeInTheDocument();
  });
});
