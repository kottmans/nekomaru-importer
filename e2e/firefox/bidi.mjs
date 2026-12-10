// A minimal WebDriver BiDi client for driving the extension in headless Firefox.
// Used only by the reproduction harness (reproduce.mjs); see docs/DEVELOPMENT.md.
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

/** A test-only add-on ID and extension UUID, set in the throwaway profile. */
export const TEST_ADDON_ID = "nekomaru-importer-test@localhost";
export const TEST_UUID = "6e6b6d72-0000-4000-8000-000000000005";
export const EXT = `moz-extension://${TEST_UUID}`;

/**
 * Start Firefox headless on a throwaway profile and open a BiDi session. System access lets
 * the harness open extension pages in tabs, which BiDi navigation refuses.
 */
export async function launch({ firefox, profile, port, onOutput }) {
  const proc = spawn(
    firefox,
    [
      "--headless",
      "--no-remote",
      "--profile",
      profile,
      "--remote-debugging-port",
      String(port),
      "--remote-allow-system-access",
      "about:blank",
    ],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, MOZ_HEADLESS: "1", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
    },
  );
  proc.stdout.on("data", onOutput);
  proc.stderr.on("data", onOutput);
  // A missing binary is an error event; unhandled, it would end the harness before cleanup.
  let failure;
  proc.on("error", (ex) => (failure = ex));
  for (let i = 0; i < 150; i++) {
    await sleep(200);
    if (failure) throw new Error(`Firefox could not start: ${failure.code ?? "error"}`);
    try {
      const ws = await connect(`ws://127.0.0.1:${port}/session`);
      const session = new Session(ws, proc);
      await session.send("session.new", { capabilities: {} });
      return session;
    } catch {
      // not up yet
    }
  }
  proc.kill("SIGKILL");
  throw new Error("Firefox did not start a BiDi session.");
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error("connect failed"));
  });
}

class Session {
  constructor(ws, proc) {
    this.ws = ws;
    this.proc = proc;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      const waiter = msg.id && this.pending.get(msg.id);
      if (!waiter) return;
      this.pending.delete(msg.id);
      if (msg.type == "error") waiter.reject(new Error(`${msg.error}: ${msg.message}`));
      else waiter.resolve(msg.result);
    };
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async contexts() {
    return (await this.send("browsingContext.getTree", {})).contexts;
  }

  async navigate(context, url) {
    await this.send("browsingContext.navigate", { context, url, wait: "complete" });
  }

  /** Open a tab from the browser window, so that it may load an extension page. */
  async openTab(url, background = true) {
    const chrome = (await this.send("browsingContext.getTree", { "moz:scope": "chrome" })).contexts[0].context;
    const before = new Set((await this.contexts()).map((c) => c.context));
    await this.eval(
      chrome,
      `(() => { const tab = gBrowser.addTab(${JSON.stringify(url)}, {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), inBackground: ${background} });
        if (!${background}) gBrowser.selectedTab = tab; return true; })()`,
    );
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      const added = (await this.contexts()).find((c) => !before.has(c.context));
      if (added) {
        await sleep(800);
        return added.context;
      }
    }
    throw new Error(`The tab for ${url} did not open.`);
  }

  close(context) {
    return this.send("browsingContext.close", { context });
  }

  async eval(context, expression) {
    const result = await this.send("script.evaluate", { target: { context }, expression, awaitPromise: true });
    if (result.type == "exception") throw new Error(`Script failed: ${result.exceptionDetails?.text}`);
    return unwrap(result.result);
  }

  async quit() {
    try {
      await Promise.race([this.send("browser.close"), sleep(3000)]);
    } catch {
      // already gone
    }
    this.proc.kill("SIGKILL");
  }
}

function unwrap(value) {
  if (!value) return value;
  switch (value.type) {
    case "string":
    case "number":
    case "boolean":
      return value.value;
    case "null":
    case "undefined":
      return null;
    case "array":
      return value.value.map(unwrap);
    case "object":
      return Object.fromEntries(value.value.map(([k, v]) => [typeof k == "string" ? k : unwrap(k), unwrap(v)]));
    default:
      return value.value;
  }
}
