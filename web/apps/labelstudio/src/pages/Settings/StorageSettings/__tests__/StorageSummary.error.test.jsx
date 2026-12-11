import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StorageSummary } from "../StorageSummary";

// The error log dialog reads the bare `location` in some providers under this app's test setup.
globalThis.location ??= window.location;

afterEach(cleanup);

const TRACEBACK =
  'Traceback (most recent call last):\n  File "base_models.py", line 1144, in save_annotations\n' +
  "StorageSyncError: Export storage 7: 1 annotation(s) failed to export because …";

const failedStorage = (meta) => ({
  id: 7,
  type: "s3",
  project: 3,
  status: "failed",
  bucket: "my-bucket",
  last_sync_count: 0,
  traceback: TRACEBACK,
  meta,
});

const openLogs = () => fireEvent.click(screen.getByText(/\(View Logs\)/));

describe("StorageSummary sync error (FIT-3893)", () => {
  it("leads with the plain-language reason and keeps the traceback behind technical details", () => {
    const message =
      "Label Studio doesn't have permission to write to \"my-bucket/target\", so 1 annotation(s) weren't exported.";
    render(<StorageSummary target="export" storage={failedStorage({ error_message: message })} storageTypes={[]} />);

    openLogs();

    expect(screen.getByTestId("storage-sync-error-message").textContent).toBe(message);
    expect(screen.queryByText(/Traceback \(most recent call last\)/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show technical details" }));
    expect(screen.getByText(/StorageSyncError: Export storage 7/)).toBeTruthy();
  });

  it("still shows the log for failures without a plain-language reason", () => {
    render(<StorageSummary target="export" storage={failedStorage({})} storageTypes={[]} />);

    openLogs();

    expect(screen.queryByTestId("storage-sync-error-message")).toBeNull();
    expect(screen.getByText(/StorageSyncError: Export storage 7/)).toBeTruthy();
  });
});
