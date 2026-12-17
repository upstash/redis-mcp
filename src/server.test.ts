import { describe, expect, it } from "bun:test";
import { FIRST_LINE, INSTRUCTIONS } from "./server";

describe("server instructions", () => {
  it("fit what Codex and Claude Code show the model", () => {
    // Codex shows only the first line of a deferred server's instructions, cut at 250 characters.
    expect(INSTRUCTIONS.split("\n")[0]).toBe(FIRST_LINE);
    expect(FIRST_LINE.length).toBeLessThanOrEqual(250);
    // Claude Code cuts server instructions after 2048 characters.
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(2048);
  });
});
