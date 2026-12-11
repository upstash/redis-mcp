/** Remove `--transport stdio` / `--transport=stdio`, the one transport value still supported. */
export function stripStdioTransport(argv: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--transport=stdio") continue;
    if (arg === "--transport" && argv[i + 1] === "stdio") {
      i++;
      continue;
    }
    out.push(arg);
  }
  return out;
}
