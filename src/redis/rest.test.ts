import { describe, expect, test } from "bun:test";
import { RAW_DATABASE_NAME } from "../config";
import { isNonRetryable, restEndpoint, runHttp } from "./rest";

describe("isNonRetryable", () => {
  // Permanent URL/scheme errors — wording differs across Node and Bun, and the
  // real reason is sometimes only in `cause`. All must be treated as fatal.
  const permanent: Array<[string, TypeError]> = [
    [
      "Node bad URL",
      new TypeError("Failed to parse URL from xxx.upstash.io", { cause: new Error("Invalid URL") }),
    ],
    ["Node bad scheme", new TypeError("fetch failed", { cause: new Error("unknown scheme") })],
    ["Bun bad URL", new TypeError("fetch() URL is invalid")],
    ["Bun bad scheme", new TypeError("protocol must be http:, https: or s3:")],
  ];
  for (const [name, error] of permanent) {
    test(`non-retryable: ${name}`, () => expect(isNonRetryable(error)).toBe(true));
  }

  // Transient network failures must still retry.
  const transient: Array<[string, unknown]> = [
    [
      "DNS failure",
      new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND db.upstash.io") }),
    ],
    [
      "connection refused",
      new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED") }),
    ],
    ["plain fetch failed", new TypeError("fetch failed")],
    ["non-TypeError", new Error("Failed to parse URL")],
  ];
  for (const [name, error] of transient) {
    test(`retryable: ${name}`, () => expect(isNonRetryable(error)).toBe(false));
  }
});

describe("restEndpoint", () => {
  test("targets the origin for a single command", () => {
    expect(restEndpoint("https://db.upstash.io", "/")).toBe("https://db.upstash.io/");
  });
  test("appends the pipeline and transaction paths", () => {
    expect(restEndpoint("https://db.upstash.io", "/pipeline")).toBe(
      "https://db.upstash.io/pipeline"
    );
    expect(restEndpoint("http://localhost:8080/", "/multi-exec")).toBe(
      "http://localhost:8080/multi-exec"
    );
  });
  test("never keeps a path, query or fragment from the configured URL", () => {
    expect(restEndpoint("https://db.upstash.io/del/users?x=1#f", "/")).toBe(
      "https://db.upstash.io/"
    );
  });
});

describe("redirects", () => {
  test("a blocked redirect is not retried", () => {
    const err = new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    expect(isNonRetryable(err)).toBe(true);
    const bunErr = Object.assign(new Error('UnexpectedRedirect fetching "http://x/"'), {
      code: "UnexpectedRedirect",
    });
    expect(isNonRetryable(bunErr)).toBe(true);
  });

  test("runHttp does not follow a redirect for a per-call override", async () => {
    let targetHits = 0;
    let redirectorHits = 0;
    const target = Bun.serve({
      port: 0,
      fetch: () => {
        targetHits++;
        return Response.json({ result: "SECRET" });
      },
    });
    const redirector = Bun.serve({
      port: 0,
      fetch: () => {
        redirectorHits++;
        return Response.redirect(`http://127.0.0.1:${target.port}/`, 307);
      },
    });
    try {
      const db = {
        name: RAW_DATABASE_NAME,
        transport: "http" as const,
        restUrl: `http://127.0.0.1:${redirector.port}`,
        restToken: "tok",
      };
      await expect(runHttp(db, [["PING"]], false)).rejects.toThrow(/redirect/);
      expect(targetHits).toBe(0);
      expect(redirectorHits).toBe(1); // not retried
    } finally {
      redirector.stop(true);
      target.stop(true);
    }
  });
});

describe("redirects for configured databases", () => {
  test("are followed", async () => {
    const target = Bun.serve({ port: 0, fetch: () => Response.json({ result: "PONG" }) });
    const redirector = Bun.serve({
      port: 0,
      fetch: () => Response.redirect(`http://127.0.0.1:${target.port}/`, 307),
    });
    try {
      const db = {
        name: "default",
        transport: "http" as const,
        restUrl: `http://127.0.0.1:${redirector.port}`,
        restToken: "tok",
      };
      expect(await runHttp(db, [["PING"]], false)).toEqual([{ command: ["PING"], result: "PONG" }]);
    } finally {
      redirector.stop(true);
      target.stop(true);
    }
  });
});
