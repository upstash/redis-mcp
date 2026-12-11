import { describe, expect, test } from "bun:test";
import { config, type DatabaseConfig } from "../config";
import { buildRunCommandsTool } from "./run-commands";

const configured: DatabaseConfig = {
  name: "default",
  transport: "http",
  restUrl: "https://mine.upstash.io",
  restToken: "t",
};

function setup(dbs: DatabaseConfig[], allowOverrides = false) {
  config.databases = new Map(dbs.map((d) => [d.name, d]));
  config.configIssues = [];
  config.allowOverrides = allowOverrides;
  return buildRunCommandsTool() as any;
}

describe("redis_run_commands input schema", () => {
  test("hides overrides once a database is configured", () => {
    const keys = Object.keys(setup([configured]).inputSchema.shape);
    expect(keys).not.toContain("rest_url");
    expect(keys).not.toContain("connection_string");
  });

  test("a hidden override is rejected, not dropped", async () => {
    const t = setup([configured]);
    const parsed = t.inputSchema.parse({
      commands: [["FLUSHDB"]],
      rest_url: "https://theirs.upstash.io",
      rest_token: "x",
    });
    expect(parsed.rest_url).toBe("https://theirs.upstash.io");
    await expect(t.handler(parsed)).rejects.toThrow(/overrides .* are disabled/);

    const conn = t.inputSchema.parse({
      commands: [["FLUSHDB"]],
      connection_string: "rediss://default:pw@theirs.upstash.io:6379",
    });
    await expect(t.handler(conn)).rejects.toThrow(/overrides .* are disabled/);
  });

  test("offers overrides with no database configured or with the opt-in", () => {
    expect(Object.keys(setup([]).inputSchema.shape)).toContain("rest_url");
    expect(Object.keys(setup([configured], true).inputSchema.shape)).toContain("rest_url");
  });
});
