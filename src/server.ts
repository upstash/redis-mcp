import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import z from "zod";
import { config } from "./config";
import { log } from "./log";
import { getTools } from "./tools";
import { handlerResponseToCallResult } from "./tool";
import { VERSION } from "./version.js";

/**
 * Codex shows only the first line of a deferred server's instructions, cut at 250 characters, so
 * this line says when to call and when to skip. Claude Code shows the whole text (up to 2048).
 */
export const FIRST_LINE =
  "Call redis_run_commands to read or change keys in the user's Redis database, and redis_search_docs before you write Upstash-specific commands (SEARCH.*, REST API, limits). Skip both for code edits, reviews and general concepts.";

export const INSTRUCTIONS = `${FIRST_LINE}

Call redis_run_commands BEFORE you answer a question about the data, guess a value, or tell the user to run redis-cli. This applies EVEN when the user does not say "Redis": checking a session, a feature flag, a cache entry, a counter, a rate limit or a leaderboard means reading the database. Prefer SCAN over KEYS.

Call redis_search_docs BEFORE you write a SEARCH.* command, and for questions about Upstash Redis limits, pricing, the REST API or which commands Upstash supports. Your training data does not cover Upstash Redis Search.

Do not call either tool for: editing, refactoring or reviewing code, writing tests with mocks, or general Redis concepts.

If the tools are deferred, load them first.`;

/** Claude Code loads tools with this key up front instead of deferring them behind tool search. */
const ALWAYS_LOAD_META = { "anthropic/alwaysLoad": true };

export function createServerInstance() {
  const server = new McpServer(
    { name: "redis-mcp", version: VERSION },
    {
      capabilities: {
        tools: {},
        logging: {},
      },
      instructions: INSTRUCTIONS,
    }
  );

  const tools = getTools();

  for (const [toolName, tool] of Object.entries(tools)) {
    server.registerTool(
      toolName,
      {
        description: tool.description,
        _meta: ALWAYS_LOAD_META,
        // Pass the whole schema, not its shape: a shape is rebuilt into a plain
        // object schema, which would drop run-commands' passthrough of undeclared
        // override fields (see buildRunCommandsTool).
        inputSchema: (tool.inputSchema ?? z.object({})) as any,
      },
      // @ts-expect-error - the SDK's generic handler typing is too strict here
      async (args) => {
        log("< tool call:", toolName, args);
        try {
          const response = handlerResponseToCallResult(await tool.handler(args));
          return response;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          log("> tool error:", message);
          return {
            content: [
              {
                type: "text",
                text: `${error instanceof Error ? error.name : "Error"}: ${message}`,
              },
              ...(config.debug && error instanceof Error
                ? [{ type: "text", text: `\nStack trace: ${error.stack ?? "n/a"}` }]
                : []),
            ],
            isError: true,
          };
        }
      }
    );
  }

  return server;
}
