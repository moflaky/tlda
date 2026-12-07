import { spawn, spawnSync, type ChildProcess, type SpawnOptions } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { STATE_DIR } from "./paths";

const REGISTRY = path.join(STATE_DIR, "pids.json");

/** Ask the OS for a free TCP port on loopback. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

function readRegistry(): number[] {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY, "utf8")) as number[];
  } catch {
    return [];
  }
}

function writeRegistry(pids: number[]) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(REGISTRY, JSON.stringify(pids));
}

/** Kill a process and everything it started (wrangler spawns workerd). Never throws. */
export function killTree(pid: number): void {
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    /* already gone */
  }
}

/** Kill every process recorded by a previous (possibly crashed) run, and forget them. */
export function killRegistered(): void {
  for (const pid of readRegistry()) killTree(pid);
  writeRegistry([]);
}

export interface Managed {
  child: ChildProcess;
  /** Last few KB of output, for error messages. */
  output(): string;
  stop(): void;
}

/**
 * Starts a child process and records its pid so global teardown can kill it even if the worker
 * that started it crashed. `detached` on POSIX puts it in its own process group for killTree.
 */
export function startManaged(cmd: string, args: string[], opts: SpawnOptions = {}): Managed {
  const child = spawn(cmd, args, {
    ...opts,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  let buf = "";
  const keep = (d: Buffer) => {
    buf = (buf + d.toString()).slice(-6000);
  };
  child.stdout?.on("data", keep);
  child.stderr?.on("data", keep);
  if (child.pid) writeRegistry([...readRegistry(), child.pid]);
  return {
    child,
    output: () => buf,
    stop() {
      if (child.pid) {
        killTree(child.pid);
        writeRegistry(readRegistry().filter((p) => p !== child.pid));
      }
    },
  };
}

export async function waitFor(
  what: string,
  probe: () => Promise<boolean>,
  {
    timeoutMs = 60_000,
    intervalMs = 250,
    onFail,
  }: { timeoutMs?: number; intervalMs?: number; onFail?: () => string } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await probe().catch(() => false)) return;
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}${onFail ? `\n${onFail()}` : ""}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
