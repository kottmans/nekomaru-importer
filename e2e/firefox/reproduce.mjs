// Reproduces the popup feedback failures (IMPORT-001, T-005) in headless Firefox against a
// Nekomaru development instance, and checks a few behaviors only a running browser shows.
//
//   pnpm build
//   node e2e/firefox/reproduce.mjs --credentials ../nekomaru/dev/local/credentials.json [scenario ...]
//
// The credentials file is the development instance's (dev/nekomaru-dev init); it is read,
// never copied. The harness creates an API token for its "user" account and deletes it at
// the end, and deletes only the posts whose files it generated. See docs/DEVELOPMENT.md.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { EXT, TEST_ADDON_ID, TEST_UUID, launch } from "./bidi.mjs";
import { startPageServer, startProxy } from "./fixtures.mjs";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    credentials: { type: "string" },
    instance: { type: "string", default: "http://127.0.0.1:8180" },
    firefox: { type: "string", default: "/usr/bin/firefox" },
    extension: { type: "string", default: "extension" },
    "hang-seconds": { type: "string", default: "60" },
    port: { type: "string", default: "9333" },
  },
});
if (!opts.credentials) {
  console.error("Usage: node e2e/firefox/reproduce.mjs --credentials <dev/local/credentials.json> [scenario ...]");
  process.exit(2);
}
const HANG = Number(opts["hang-seconds"]);
const creds = JSON.parse(readFileSync(opts.credentials, "utf8"));
const basic = (who) => "Basic " + Buffer.from(`${creds[who].name}:${creds[who].password}`).toString("base64");
const RUN = Date.now() % 1000000;

async function api(method, path, auth, body) {
  const res = await fetch(new URL("/api/" + path, opts.instance), {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: auth },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${data.name}`);
  return data;
}

// ---------- setup ----------
const work = mkdtempSync(join(tmpdir(), "nekomaru-importer-e2e-"));
const output = [];
const pages = await startPageServer();
const proxy = await startProxy(opts.instance);
const token = await api("POST", `user-token/${encodeURIComponent(creds.user.name)}`, basic("user"), {
  note: "importer e2e reproduction run",
  enabled: true,
});
const site = { id: crypto.randomUUID(), domain: proxy.origin, username: creds.user.name, authToken: token.token };
const tokenAuth = "Token " + Buffer.from(`${site.username}:${site.authToken}`).toString("base64");
const startMax = (await api("GET", "posts/?limit=1&fields=id", tokenAuth)).results[0]?.id ?? 0;

cpSync(resolve(opts.extension), join(work, "ext"), { recursive: true });
const manifest = JSON.parse(readFileSync(join(work, "ext/manifest.json"), "utf8"));
manifest.browser_specific_settings = { gecko: { id: TEST_ADDON_ID } };
writeFileSync(join(work, "ext/manifest.json"), JSON.stringify(manifest));
const prefs = {
  "extensions.webextensions.uuids": JSON.stringify({ [TEST_ADDON_ID]: TEST_UUID }),
  "devtools.console.stdout.chrome": true,
  "devtools.console.stdout.content": true,
  "browser.shell.checkDefaultBrowser": false,
  "datareporting.policy.dataSubmissionEnabled": false,
  "browser.aboutwelcome.enabled": false,
  "app.update.enabled": false,
  "extensions.update.enabled": false,
};
const profile = join(work, "profile");
mkdirSync(profile);
writeFileSync(
  join(profile, "user.js"),
  Object.entries(prefs)
    .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
    .join("\n"),
);

const ff = await launch({
  firefox: opts.firefox,
  profile,
  port: Number(opts.port),
  onOutput: (chunk) => output.push(chunk.toString()),
});

// ---------- helpers ----------
let pageTab;
const results = [];
const record = (name, kind, outcome, evidence) => {
  results.push({ name, kind, outcome, evidence });
  console.log(`${outcome.padEnd(16)} ${name}: ${evidence}`);
};
async function configure(extra = {}) {
  const tab = await ff.openTab(`${EXT}/dist/options/index.html`);
  const cfg = { version: 1, sites: [site], selectedSiteId: site.id, ...extra };
  await ff.eval(tab, `browser.storage.local.set({ config: ${JSON.stringify(JSON.stringify(cfg))} }).then(() => true)`);
  await ff.close(tab);
}
const showPage = (n) => ff.navigate(pageTab, `${pages.origin}/page/${n}.html`);
let pageNumber = 0;
const freshPage = () => showPage(RUN * 100 + ++pageNumber);

/** Open the popup for the active page, in a background tab, and pick "Upload as content". */
async function openPopup() {
  const tab = await ff.openTab(`${EXT}/dist/popup/index.html`);
  for (
    let i = 0;
    i < 100 && (await ff.eval(tab, `document.querySelectorAll(".popup-right select option").length`)) < 2;
    i++
  ) {
    await sleep(100);
  }
  await ff.eval(
    tab,
    `(() => { const s = document.querySelector(".popup-right select");
      s.selectedIndex = [...s.options].findIndex((o) => o.text.includes("Upload as content"));
      s.dispatchEvent(new Event("change")); return true; })()`,
  );
  await sleep(300);
  return tab;
}
const messages = (tab) =>
  ff.eval(tab, `(document.querySelector(".popup-messages")?.innerText ?? "").trim().replace(/\\s+/g, " ")`);
const click = (tab, label) =>
  ff.eval(
    tab,
    `[...document.querySelectorAll("button")].find((b) => b.innerText.trim() == ${JSON.stringify(label)}).click()`,
  );
const withStore = (tab, body) =>
  ff.eval(
    tab,
    `(() => { const popup = document.querySelector("#app").__vue_app__.config.globalProperties.$pinia.state.value.popup;
      const post = popup.posts.find((x) => x.id == popup.selectedPostId); ${body} })()`,
  );
/** The messages the popup shows over time, as "t+<s>s: <text>" for each change. */
async function watch(tab, seconds, every = 1) {
  const seen = [];
  for (let t = 0; t <= seconds; t += every) {
    const text = await messages(tab);
    if (seen.at(-1)?.text !== text) seen.push({ t, text });
    if (t < seconds) await sleep(every * 1000);
  }
  return { last: seen.at(-1).text, all: seen.map((s) => `t+${s.t}s "${s.text}"`).join(", ") };
}
const newest = async () => (await api("GET", "posts/?limit=1&fields=id,source,tags", tokenAuth)).results[0];
const rules = (list) => (proxy.state.rules = list);
const uploaded = (text) => /Uploaded post \d+/.test(text);

// ---------- scenarios ----------
const scenarios = {
  async "import-control"() {
    rules([]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 6);
    record("import-control", "control", uploaded(seen.last) ? "ok" : "FAILED", seen.all);
    await ff.close(tab);
  },

  async "close-during-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: 8 }]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await sleep(2000);
    await ff.close(tab);
    await sleep(9000);
    const created = await newest();
    tab = await openPopup();
    const seen = await watch(tab, 3);
    const outcome = created.id > startMax && !uploaded(seen.last) ? "REPRODUCED" : "not reproduced";
    record(
      "close-during-import",
      "H1",
      outcome,
      `post ${created.id} was created; the reopened popup shows ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "reopen-during-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: 10 }]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await sleep(2000);
    await ff.close(tab);
    await sleep(1000);
    tab = await openPopup();
    const seen = await watch(tab, 12);
    const created = await newest();
    const outcome = !uploaded(seen.last) ? "REPRODUCED" : "not reproduced";
    record(
      "reopen-during-import",
      "H1",
      outcome,
      `post ${created.id} was created while the reopened popup showed ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "duplicate-control"() {
    rules([]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await watch(tab, 3);
    await ff.close(tab);
    tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    record("duplicate-control", "control", /Post already uploaded/.test(seen.last) ? "ok" : "FAILED", seen.all);
    await ff.close(tab);
  },

  async "duplicate-warning-after-reopen"() {
    rules([]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await watch(tab, 3);
    await ff.close(tab);
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: 6 }]);
    tab = await openPopup();
    await click(tab, "Import");
    await sleep(1500);
    await ff.close(tab);
    tab = await openPopup();
    const seen = await watch(tab, 8);
    const outcome = !/already uploaded/.test(seen.last) ? "REPRODUCED" : "not reproduced";
    record(
      "duplicate-warning-after-reopen",
      "H1",
      outcome,
      `second import of the same file; reopened popup shows ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "find-similar-after-reopen"() {
    rules([{ method: "POST", path: /^\/api\/posts\/reverse-search\/?$/, action: "delay", seconds: 6 }]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Find similar");
    await sleep(1500);
    await ff.close(tab);
    tab = await openPopup();
    const seen = await watch(tab, 8);
    const outcome = !/similar|already uploaded/i.test(seen.last) ? "REPRODUCED" : "not reproduced";
    record("find-similar-after-reopen", "H1", outcome, `reopened popup shows ${seen.all}`);
    await ff.close(tab);
  },

  async "hung-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, HANG, 5);
    record(
      "hung-import",
      "H2",
      seen.last == "Uploading..." ? "REPRODUCED" : "not reproduced",
      `for ${HANG} s: ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "hung-find-similar"() {
    rules([{ method: "POST", path: /^\/api\/posts\/reverse-search\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Find similar");
    const seen = await watch(tab, HANG, 5);
    const outcome = seen.last == "Searching for similar posts..." ? "REPRODUCED" : "not reproduced";
    record("hung-find-similar", "H2", outcome, `for ${HANG} s: ${seen.all}`);
    await ff.close(tab);
  },

  async "hung-staging"() {
    rules([{ method: "POST", path: /^\/api\/uploads\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, HANG, 5);
    record(
      "hung-staging",
      "H2",
      seen.last == "Uploading..." ? "REPRODUCED" : "not reproduced",
      `for ${HANG} s: ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "slow-import-control"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: 20 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 25, 5);
    record("slow-import-control", "control", uploaded(seen.last) ? "ok" : "FAILED", seen.all);
    await ff.close(tab);
  },

  async "pool-failure-after-creation"() {
    rules([{ method: "GET", path: /^\/api\/pools\/?$/, action: "status", status: 500 }]);
    await freshPage();
    const t = Date.now();
    const tab = await openPopup();
    await withStore(tab, `post.pools.push({ names: ["e2e_pool_${RUN}"] }); return true;`);
    await click(tab, "Import");
    const seen = await watch(tab, 5);
    const created = proxy.since(t).some((l) => /^POST \/api\/posts -> 200/.test(l));
    const outcome = created && /Couldn't upload post/.test(seen.last) ? "REPRODUCED" : "not reproduced";
    record(
      "pool-failure-after-creation",
      "H3",
      outcome,
      `requests ${JSON.stringify(proxy.since(t))}; popup shows ${seen.all}`,
    );
    await ff.close(tab);
  },

  async "find-similar-without-instance-data"() {
    rules([]);
    await freshPage();
    const t = Date.now();
    const tab = await openPopup();
    // The state the code guards against with "This should never happen!", injected.
    await withStore(tab, `post.instanceSpecificData = {}; return true;`);
    await click(tab, "Find similar");
    const seen = await watch(tab, 4);
    const outcome = seen.last == "" && proxy.since(t).length == 0 ? "REPRODUCED" : "not reproduced";
    record("find-similar-without-instance-data", "H4", outcome, `no request was sent; popup shows ${seen.all}`);
    await ff.close(tab);
  },

  async "failed-import-control"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "status", status: 500 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    record(
      "failed-import-control",
      "control",
      /Couldn't upload post\. Injected HTTP 500/.test(seen.last) ? "ok" : "FAILED",
      seen.all,
    );
    await ff.close(tab);
  },

  async "failed-staging-message"() {
    rules([{ method: "POST", path: /^\/api\/uploads\/?$/, action: "status", status: 502 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    record(
      "failed-staging-message",
      "new",
      /\[object Object\]/.test(seen.last) ? "REPRODUCED" : "not reproduced",
      seen.all,
    );
    await ff.close(tab);
  },

  async "notifications-follow-the-setting"() {
    rules([]);
    const lists = {};
    for (const on of [false, true]) {
      await configure({ sendUploadNotifications: on });
      await freshPage();
      const tab = await openPopup();
      await click(tab, "Import");
      await watch(tab, 3);
      lists[on ? "on" : "off"] = await ff.eval(
        tab,
        `browser.notifications.getAll().then((x) => Object.keys(x).length)`,
      );
      await ff.close(tab);
    }
    await configure();
    record(
      "notifications-follow-the-setting",
      "control",
      lists.off == 0 && lists.on == 1 ? "ok" : "FAILED",
      JSON.stringify(lists),
    );
  },

  async "tag-import-and-source"() {
    rules([]);
    await freshPage();
    let tab = await openPopup();
    const artist = `e2e_artist_${RUN}`;
    await withStore(
      tab,
      `post.tags.push({ names: ["${artist}"], category: "artist", implications: [] },
        { names: ["e2e_plain_${RUN}"], category: "", implications: [] }); return true;`,
    );
    await click(tab, "Import");
    await watch(tab, 3);
    await ff.close(tab);
    const post = await newest();
    const typed = post.tags.find((t) => t.names[0] == artist)?.category;
    const pageKept = post.source?.startsWith(`${pages.origin}/page/`);
    await ff.navigate(pageTab, `${pages.origin}/img/${RUN * 100 + ++pageNumber}.png`);
    tab = await openPopup();
    await click(tab, "Import");
    await watch(tab, 3);
    await ff.close(tab);
    const imagePage = await newest();
    const ok = typed == "artist" && pageKept && !imagePage.source;
    record(
      "tag-import-and-source",
      "verify",
      ok ? "ok" : "FAILED",
      `typed tag category ${typed}; page post source ${post.source}; image-page post source ${JSON.stringify(imagePage.source)}`,
    );
  },
};

// ---------- run ----------
let failed = false;
try {
  await ff.send("webExtension.install", { extensionData: { type: "path", path: join(work, "ext") } });
  pageTab = (await ff.contexts())[0].context;
  await configure();
  for (const name of positionals.length ? positionals : Object.keys(scenarios)) {
    if (!scenarios[name]) throw new Error(`Unknown scenario ${name}`);
    try {
      await scenarios[name]();
    } catch (ex) {
      failed = true;
      record(name, "harness", "HARNESS ERROR", ex.message);
    }
  }
  const console_ = output.join("");
  const leaked = console_.includes(site.authToken) || console_.includes(tokenAuth.slice(6));
  record(
    "no-token-in-console",
    "verify",
    leaked ? "FAILED" : "ok",
    `${console_.split("\n").length} lines of browser output checked`,
  );
} finally {
  rules([]);
  await ff.quit();
  // Delete only posts made from this run's generated files, then this run's tags and token.
  const admin = basic("admin");
  const mine = (await api("GET", `posts/?query=id-min:${startMax + 1}&limit=100&fields=id,version,checksum`, admin))
    .results;
  let deleted = 0;
  for (const post of mine.filter((p) => pages.served.has(p.checksum))) {
    await api("DELETE", `post/${post.id}`, admin, { version: post.version });
    deleted++;
  }
  const tags = (await api("GET", `tags/?query=e2e_*_${RUN}&limit=100&fields=names,version`, admin)).results;
  for (const tag of tags)
    await api("DELETE", `tag/${encodeURIComponent(tag.names[0])}`, admin, { version: tag.version });
  await api("DELETE", `user-token/${encodeURIComponent(creds.user.name)}/${token.token}`, basic("user"), {
    version: token.version,
  });
  pages.close();
  proxy.close();
  rmSync(work, { recursive: true, force: true });
  console.log(`cleanup: deleted ${deleted} posts and ${tags.length} tags made by this run, and its token`);
}
process.exit(failed || results.some((r) => r.outcome == "FAILED") ? 1 : 0);
