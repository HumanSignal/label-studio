import { environmentFor } from "./environment.mjs";
import "./progress";
import { relative } from "node:path";
import { afterEach, mock } from "bun:test";
import { bunJest, resetMockState } from "./compat";

// Bun.main identifies the current file in each isolated test environment.
const file = relative(process.cwd(), Bun.main).replaceAll("\\", "/");
const environment = environmentFor(file);
if (environment === "node") {
  afterEach(() => {
    bunJest.useRealTimers();
    mock.restore();
    resetMockState();
  });
} else {
  await import("./dom");
  if (environment === "editor") await import("./editor");
}
