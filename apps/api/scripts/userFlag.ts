import { fileURLToPath } from "node:url";
/** Admin: flag or unflag a user. `pnpm --filter api user:flag <email> [--off] [--remote]`. */
import { spawnSync } from "node:child_process";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Pure SQL builder (unit-tested). Email is lowercased and quote-escaped. */
export function buildFlagSql(email: string, off = false): string {
  return `UPDATE users SET flagged = ${off ? 0 : 1} WHERE email = ${q(email.trim().toLowerCase())};`;
}

export function buildFlagCommand(sql: string, remote: boolean): string[] {
  return ["wrangler", "d1", "execute", "tlda", remote ? "--remote" : "--local", "--command", sql];
}

export function parseArgs(argv: string[]) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const email = argv.find((a) => !a.startsWith("--"));
  return { email, off: flags.has("--off"), remote: flags.has("--remote") };
}

function main() {
  const { email, off, remote } = parseArgs(process.argv.slice(2));
  if (!email || !email.includes("@")) {
    console.error("usage: user:flag <email> [--off] [--remote]");
    process.exit(2);
  }
  const cmd = buildFlagCommand(buildFlagSql(email, off), remote);
  if (remote) {
    // Remote D1 is not touched until deploy: print only.
    console.log(
      "--remote: not executing. Would run:\n" + cmd.map((a) => JSON.stringify(a)).join(" "),
    );
    return;
  }
  // Run wrangler's JS entry with this node: no shell (the SQL stays one argv item), and no
  // wrangler.cmd shim, which spawnSync can't start on Windows without a shell.
  const entry = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
  const r = spawnSync(process.execPath, [entry, ...cmd.slice(1)], {
    stdio: "inherit",
    shell: false,
  });
  process.exit(r.status ?? 1);
}

if (process.argv[1] && /userFlag\.ts$/.test(process.argv[1])) main();
