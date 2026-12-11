import { expect, test } from "bun:test";
import { closeAllTcp, runTcp } from "./tcp";

test("a TCP host that never answers fails the call instead of hanging", async () => {
  const db = { name: "t", transport: "tcp" as const, connectionString: "redis://127.0.0.1:1" };
  const started = Date.now();
  await expect(runTcp(db, [["PING"]], false)).rejects.toThrow();
  expect(Date.now() - started).toBeLessThan(5000);
  // A second call tries again with a fresh client instead of a stuck one.
  await expect(runTcp(db, [["PING"]], false)).rejects.toThrow();
  await closeAllTcp();
});
