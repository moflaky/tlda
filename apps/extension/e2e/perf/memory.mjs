// Memory/CPU measurement: same churning LinkedIn fixture with and without the extension.
// Run: pnpm perf:memory   (build first: pnpm --filter extension build). Env: PERF_SECONDS (default 90).
import { chromium } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, "..", "..");
const DIST = path.join(EXT, "dist");
const FIXTURE = fs.readFileSync(path.join(EXT, "test", "pages", "linkedin-2026-view.html"), "utf8");
const OUT = path.join(EXT, "e2e", "artifacts", "perf-memory.json");
const DURATION_S = Number(process.env.PERF_SECONDS ?? 90);
const SAMPLE_MS = 10_000;
const SWITCH_MS = 10_000;
const MB = 1024 * 1024;

const churn = () => {
  const host = document.createElement("div");
  host.id = "perf-churn";
  document.body.appendChild(host);
  let n = 0;
  setInterval(() => {
    n++;
    for (let i = 0; i < 3; i++) {
      const el = document.createElement("div");
      el.className = "ad-" + (n % 7);
      el.innerHTML = `<span>Sponsored ${n}.${i}</span><a href="/ads/${n}">promo</a>`;
      host.appendChild(el);
    }
    while (host.children.length > 40) host.firstElementChild.remove();
    const mid = host.children[Math.floor(host.children.length / 2)];
    if (mid) mid.textContent = "Updated " + new Date().toISOString();
    let badge = document.getElementById("perf-badge");
    if (!badge) {
      badge = document.createElement("span");
      badge.id = "perf-badge";
      document.body.prepend(badge);
    }
    badge.textContent = `(${n % 100}) notifications`;
  }, 100);
  let jobs = 0;
  window.__switchJob = () => {
    jobs++;
    const id = 4000 + jobs;
    history.pushState({}, "", `/jobs/view/${id}/?currentJobId=${id}`);
    const t = document.querySelector(".t7qq1");
    if (t) t.textContent = `Platform Reliability Engineer ${id}`;
    const p = document.querySelector('[data-testid="expandable-text-box"] p');
    if (p)
      p.textContent = `Description for job ${id}. ` + "Lorem ipsum dolor sit amet. ".repeat(20);
  };
};

async function metrics(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

// Raw CDP to the service worker target (Playwright can't open a CDPSession on a Worker).
async function workerHeapMB(port, extId) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const t = list.find((x) => x.type === "service_worker" && x.url.includes(extId));
    if (!t) return null;
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      pending.get(m.id)?.(m);
    };
    const call = (method) =>
      new Promise((res) => {
        const i = ++id;
        pending.set(i, res);
        ws.send(JSON.stringify({ id: i, method }));
      });
    await call("HeapProfiler.collectGarbage");
    const r = await call("Runtime.getHeapUsage");
    ws.close();
    return r.result ? r.result.usedSize / MB : null;
  } catch {
    return null;
  }
}

async function run(withExt) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tlda-perf-"));
  const dbgPort = 9400 + Math.floor(Math.random() * 400);
  const args = withExt
    ? [
        `--remote-debugging-port=${dbgPort}`,
        `--disable-extensions-except=${DIST}`,
        `--load-extension=${DIST}`,
      ]
    : [];
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 900 },
    args,
  });
  await context.route(
    (u) => /^https?:$/.test(u.protocol) && !["127.0.0.1", "localhost"].includes(u.hostname),
    (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === "www.linkedin.com" && route.request().resourceType() === "document")
        return route.fulfill({ status: 200, contentType: "text/html", body: FIXTURE });
      if (u.hostname === "www.linkedin.com")
        return route.fulfill({ status: 200, contentType: "image/png", body: "" });
      return route.abort("blockedbyclient");
    },
  );
  const result = { withExt, samples: [] };
  let sw;
  if (withExt) {
    sw =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker", { timeout: 30_000 }));
    result.extensionId = new URL(sw.url()).host;
  }
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Runtime.enable");
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (e) => contexts.push(e.context));
  await cdp.send("Runtime.disable");
  await cdp.send("Runtime.enable");
  await page.goto("https://www.linkedin.com/jobs/view/4000/");
  await page.waitForTimeout(1500);

  // Detection-rate probe: patch DOM query methods inside the extension's isolated world only.
  if (withExt) {
    const iso = contexts.filter((c) =>
      c.origin.startsWith("chrome-extension://" + result.extensionId),
    );
    result.isolatedWorlds = iso.length;
    for (const c of iso) {
      await cdp
        .send("Runtime.evaluate", {
          contextId: c.id,
          expression: `(() => {
            const w = (globalThis.__tldaProbe = { calls: 0, bursts: 0, last: 0 });
            for (const k of ["querySelector", "querySelectorAll", "getElementById", "getElementsByTagName"]) {
              for (const proto of [Document.prototype, Element.prototype]) {
                const o = proto[k]; if (!o) continue;
                proto[k] = function (...a) {
                  const t = performance.now();
                  w.calls++; if (t - w.last > 50) w.bursts++; w.last = t;
                  return o.apply(this, a);
                };
              }
            }
            return true; })()`,
        })
        .catch(() => undefined);
    }
    result._isoIds = iso.map((c) => c.id);
  }

  await page.evaluate(churn);
  const heapGc = () => cdp.send("HeapProfiler.collectGarbage").catch(() => undefined);
  await heapGc();
  const start = Date.now();
  let prev = await metrics(cdp);
  const base = prev;
  const nSamples = Math.floor((DURATION_S * 1000) / SAMPLE_MS);
  for (let i = 1; i <= nSamples; i++) {
    const tickStart = Date.now();
    const switchTimes = Math.floor(SAMPLE_MS / SWITCH_MS);
    await page.waitForTimeout(SAMPLE_MS - 1500);
    for (let s = 0; s < switchTimes; s++) await page.evaluate(() => window.__switchJob());
    await page.waitForTimeout(1500 - 0);
    // sample CPU deltas before GC, heap after GC
    const m = await metrics(cdp);
    const s = {
      t: Math.round((Date.now() - start) / 1000),
      scriptMs: (m.ScriptDuration - prev.ScriptDuration) * 1000,
      taskMs: (m.TaskDuration - prev.TaskDuration) * 1000,
    };
    prev = m;
    await heapGc();
    const g = await metrics(cdp);
    Object.assign(s, {
      heapMB: g.JSHeapUsedSize / MB,
      nodes: g.Nodes,
      listeners: g.JSEventListeners,
      documents: g.Documents,
    });
    result.samples.push(s);
    void tickStart;
  }
  const total = await metrics(cdp);
  result.durationS = (Date.now() - start) / 1000;
  result.scriptMsTotal = (total.ScriptDuration - base.ScriptDuration) * 1000;
  result.taskMsTotal = (total.TaskDuration - base.TaskDuration) * 1000;

  if (withExt) {
    for (const id of result._isoIds ?? []) {
      const r = await cdp
        .send("Runtime.evaluate", {
          contextId: id,
          expression: "JSON.stringify(globalThis.__tldaProbe||null)",
        })
        .catch(() => null);
      const p = r?.result?.value ? JSON.parse(r.result.value) : null;
      if (p && p.calls > 0) result.detection = p;
    }
    delete result._isoIds;
    // service worker heap (wake it if idle)
    void (context.serviceWorkers()[0] ?? sw);
    // side panel, signed out
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 400, height: 900 });
    await panel.goto(`chrome-extension://${result.extensionId}/src/sidepanel/index.html`);
    await panel.waitForTimeout(3000);
    const pc = await context.newCDPSession(panel);
    await pc.send("Performance.enable");
    await pc.send("HeapProfiler.collectGarbage").catch(() => undefined);
    const pm = await metrics(pc);
    result.sidePanel = { heapMB: pm.JSHeapUsedSize / MB, nodes: pm.Nodes };
    // read the worker last: the panel load wakes it if Chrome had idled it out during the run
    result.serviceWorkerHeapMB = await workerHeapMB(dbgPort, result.extensionId);
  }
  await context.close().catch(() => undefined);
  fs.rmSync(profile, { recursive: true, force: true });
  return result;
}

if (!fs.existsSync(path.join(DIST, "manifest.json"))) {
  console.error("dist/ missing: run `pnpm --filter extension build` first.");
  process.exit(1);
}
const base = await run(false);
const ext = await run(true);

const first = (r) => r.samples[0];
const last = (r) => r.samples.at(-1);
const perMin = (ms, r) => (ms / r.durationS) * 60;
const mean = (r, k) => r.samples.reduce((a, s) => a + s[k], 0) / r.samples.length;
const summary = {
  durationS: DURATION_S,
  heapOverheadMB: mean(ext, "heapMB") - mean(base, "heapMB"),
  heapGrowthMB: {
    base: last(base).heapMB - first(base).heapMB,
    ext: last(ext).heapMB - first(ext).heapMB,
  },
  nodeGrowth: {
    base: last(base).nodes - first(base).nodes,
    ext: last(ext).nodes - first(ext).nodes,
  },
  listenerGrowth: {
    base: last(base).listeners - first(base).listeners,
    ext: last(ext).listeners - first(ext).listeners,
  },
  scriptMsPerMin: { base: perMin(base.scriptMsTotal, base), ext: perMin(ext.scriptMsTotal, ext) },
  taskMsPerMin: { base: perMin(base.taskMsTotal, base), ext: perMin(ext.taskMsTotal, ext) },
  serviceWorkerHeapMB: ext.serviceWorkerHeapMB,
  sidePanel: ext.sidePanel,
  detection: ext.detection
    ? { ...ext.detection, burstsPerMin: (ext.detection.bursts / ext.durationS) * 60 }
    : null,
};
summary.addedScriptMsPerMin = summary.scriptMsPerMin.ext - summary.scriptMsPerMin.base;
summary.flags = [
  summary.heapOverheadMB > 5 && "content-script heap overhead > 5 MB",
  summary.heapGrowthMB.ext > 2 &&
    summary.heapGrowthMB.base <= 2 &&
    "heap growth > 2 MB with extension only",
  summary.addedScriptMsPerMin > 200 && "added script CPU > 200 ms/min",
  (summary.serviceWorkerHeapMB ?? 0) > 10 && "service worker heap > 10 MB",
].filter(Boolean);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ base, ext, summary }, null, 2));

const f = (n, d = 1) => (n == null ? "n/a" : n.toFixed(d));
console.log(
  `\nMemory/CPU over ${DURATION_S}s (LinkedIn fixture, churn every 100 ms, job switch every 10 s)\n`,
);
console.table({
  "without extension": {
    "heap MB (avg)": f(mean(base, "heapMB")),
    "nodes (last)": last(base).nodes,
    "listeners (last)": last(base).listeners,
    "script ms/min": f(summary.scriptMsPerMin.base, 0),
    "task ms/min": f(summary.taskMsPerMin.base, 0),
  },
  "with extension": {
    "heap MB (avg)": f(mean(ext, "heapMB")),
    "nodes (last)": last(ext).nodes,
    "listeners (last)": last(ext).listeners,
    "script ms/min": f(summary.scriptMsPerMin.ext, 0),
    "task ms/min": f(summary.taskMsPerMin.ext, 0),
  },
});
console.table({
  "without extension": {
    "heap MB": f(summary.heapGrowthMB.base, 2),
    nodes: summary.nodeGrowth.base,
    listeners: summary.listenerGrowth.base,
  },
  "with extension": {
    "heap MB": f(summary.heapGrowthMB.ext, 2),
    nodes: summary.nodeGrowth.ext,
    listeners: summary.listenerGrowth.ext,
  },
});
console.log("Growth first->last sample (after forced GC) above.");
console.log(
  `Added script CPU: ${f(summary.addedScriptMsPerMin, 0)} ms/min; heap overhead: ${f(summary.heapOverheadMB)} MB`,
);
console.log(
  `Service worker heap: ${f(summary.serviceWorkerHeapMB)} MB; side panel (signed out): ${f(summary.sidePanel?.heapMB)} MB, ${summary.sidePanel?.nodes} nodes`,
);
console.log(
  summary.detection
    ? `Detection probe (DOM query bursts in isolated world): ${summary.detection.bursts} bursts, ${f(summary.detection.burstsPerMin, 0)}/min, ${summary.detection.calls} query calls`
    : "Detection rate: probe found no isolated-world activity (could not measure from outside).",
);
console.log(summary.flags.length ? "FLAGS: " + summary.flags.join("; ") : "No budget flags.");
console.log("JSON: " + OUT);
