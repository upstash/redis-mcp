#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Command } from "commander";
import { createServerInstance } from "./server.js";
import { config, type DatabaseConfig, parseDatabaseArgs, parseDatabasesFromEnv } from "./config";
import { stripStdioTransport } from "./cli";
import { initDebugLog } from "./log";
import { closeAllTcp } from "./redis/tcp";
import "dotenv/config";

function envBool(value: string | undefined): boolean {
  return value === "1" || value?.toLowerCase() === "true";
}

// Pull database-definition flags (--database / --rest-url / --rest-token / --url)
// out of argv first; hand the rest to commander.
const {
  databases: cliDatabases,
  issues: cliIssues,
  rest,
} = parseDatabaseArgs(process.argv.slice(2));

const program = new Command()
  .option("--readonly", "best-effort: reject write commands")
  .option(
    "--allow-overrides",
    "accept per-call credential overrides even when a database is configured"
  )
  .option("--disable-telemetry", "disable Upstash-Telemetry-* headers on HTTP requests")
  .option("--debug", "enable debug logging")
  .allowUnknownOption();

// The HTTP transport was removed: it served the tools to anyone who could reach
// the port. `--transport stdio` is still accepted, since it was always valid;
// anything else fails loudly instead of silently starting on stdio.
const argv = stripStdioTransport(rest);
if (argv.some((arg) => /^--(transport|port)(=|$)/.test(arg))) {
  console.error(
    "Only stdio is supported: --transport http and --port were removed. " +
      "Configure your MCP client to start it as a stdio server (npx -y @upstash/redis-mcp)."
  );
  process.exit(1);
}

program.parse(argv, { from: "user" });

const opts = program.opts<{
  readonly?: boolean;
  allowOverrides?: boolean;
  disableTelemetry?: boolean;
  debug?: boolean;
}>();

config.debug = opts.debug ?? false;
if (config.debug) initDebugLog(new URL("../", import.meta.url).pathname);

config.allowOverrides =
  (opts.allowOverrides ?? false) || envBool(process.env.UPSTASH_REDIS_ALLOW_OVERRIDES);
config.readonly = (opts.readonly ?? false) || envBool(process.env.UPSTASH_REDIS_READONLY);
config.disableTelemetry =
  (opts.disableTelemetry ?? false) || envBool(process.env.UPSTASH_DISABLE_TELEMETRY);

// Merge databases: environment first, CLI definitions override by name.
const envParsed = parseDatabasesFromEnv(process.env);
const databases = new Map<string, DatabaseConfig>(envParsed.databases);
for (const [name, db] of cliDatabases) databases.set(name, db);
config.databases = databases;

// Keep only issues for databases that didn't end up successfully configured
// (a valid CLI definition can supersede a broken env one of the same name).
config.configIssues = [...envParsed.issues, ...cliIssues].filter((i) => !databases.has(i.name));

// A misconfigured database does not crash the server: the diagnostics ride out
// in the tool-call error (the agent never sees stderr). Still echo to stderr so
// a human reading the MCP host logs can see what's wrong.
if (config.configIssues.length > 0) {
  console.error(
    "Upstash Redis MCP: some databases are misconfigured and were skipped:\n" +
      config.configIssues.map((i) => `  - ${i.message}`).join("\n")
  );
}

if (databases.size === 0) {
  console.error(
    "No Upstash Redis database configured via env/CLI — redis_run_commands will require raw " +
      "credentials (rest_url + rest_token, or connection_string) in each call. To configure one, " +
      "set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or UPSTASH_REDIS_TCP_URL) or pass " +
      "--rest-url/--rest-token/--url."
  );
}

const shutdown = () => {
  void closeAllTcp().finally(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

async function main() {
  const server = createServerInstance();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Upstash Redis MCP Server running on stdio");
}

// eslint-disable-next-line unicorn/prefer-top-level-await
main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
