import { afterEach, beforeEach } from "bun:test";
import { writeSync } from "node:fs";

// A private pipe lets the parent detect a blocked import, test or teardown even
// when fake timers are installed. A direct bun test has no parent to notify.
if (process.env.UNIT_PROGRESS_FD === "3") {
  delete process.env.UNIT_PROGRESS_FD;
  beforeEach(() => {
    writeSync(3, new Uint8Array([0]));
  });
  afterEach(() => {
    writeSync(3, new Uint8Array([1]));
  });
}
