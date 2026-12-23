import { expect, test } from "bun:test";

test("playback belongs to the individual media element", async () => {
  const playing = document.createElement("video");
  const idle = document.createElement("video");
  await playing.play();
  expect(playing.paused).toBe(false);
  expect(idle.paused).toBe(true);
});
