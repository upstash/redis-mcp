import { describe, expect, test } from "bun:test";
import { stripStdioTransport } from "./cli";

describe("stripStdioTransport", () => {
  test("drops --transport stdio in both forms", () => {
    expect(stripStdioTransport(["--transport", "stdio", "--readonly"])).toEqual(["--readonly"]);
    expect(stripStdioTransport(["--debug", "--transport=stdio"])).toEqual(["--debug"]);
  });

  test("keeps other transports and --port so they are rejected", () => {
    expect(stripStdioTransport(["--transport", "http"])).toEqual(["--transport", "http"]);
    expect(stripStdioTransport(["--transport=http"])).toEqual(["--transport=http"]);
    expect(stripStdioTransport(["--transport"])).toEqual(["--transport"]);
    expect(stripStdioTransport(["--port", "3000"])).toEqual(["--port", "3000"]);
  });
});
