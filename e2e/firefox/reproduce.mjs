// Checks the popup feedback cases that T-005 reproduced (IMPORT-001) and T-011 fixed, in
// headless Firefox against a Nekomaru development instance, plus a few behaviors only a
// running browser shows.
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
import { png, sha1, startPageServer, startProxy } from "./fixtures.mjs";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    credentials: { type: "string" },
    instance: { type: "string", default: "http://127.0.0.1:8180" },
    firefox: { type: "string", default: "/usr/bin/firefox" },
    extension: { type: "string", default: "extension" },
    deadline: { type: "string", default: "8" },
    port: { type: "string", default: "9333" },
  },
});
if (!opts.credentials) {
  console.error("Usage: node e2e/firefox/reproduce.mjs --credentials <dev/local/credentials.json> [scenario ...]");
  process.exit(2);
}
// Short request deadlines, so that the hung-instance scenarios end quickly (stored setting).
const write = Number(opts.deadline);
const TIMEOUTS = { read: write, search: write, write, fetch: write };
const creds = JSON.parse(readFileSync(opts.credentials, "utf8"));
const basic = (who) => "Basic " + Buffer.from(`${creds[who].name}:${creds[who].password}`).toString("base64");
const RUN = Date.now() % 1000000;

/**
 * A request to the instance's API. An error names the method, the first path segment and
 * the status only: a path such as user-token/<name>/<token> carries the token.
 */
async function api(method, path, auth, body) {
  const res = await fetch(new URL("/api/" + path, opts.instance), {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: auth },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const name = /^[A-Za-z]{1,64}$/.test(data.name ?? "") ? ` ${data.name}` : "";
    throw new Error(`${method} ${path.split(/[/?]/)[0]}: HTTP ${res.status}${name}`);
  }
  return data;
}

// ---------- setup (cleaned up by the finally block at the end, whatever fails) ----------
let work, pages, proxy, token, site, tokenAuth, startMax, ff;
const output = [];
let failed = false;
/** Run one cleanup step; a failure is reported and does not stop the steps after it. */
async function cleanupStep(what, fn) {
  try {
    return await fn();
  } catch (ex) {
    failed = true;
    console.log(`cleanup: couldn't ${what}: ${ex.message}`);
  }
}

async function setUp() {
  work = mkdtempSync(join(tmpdir(), "nekomaru-importer-e2e-"));
  pages = await startPageServer();
  proxy = await startProxy(opts.instance);
  token = await api("POST", `user-token/${encodeURIComponent(creds.user.name)}`, basic("user"), {
    note: "importer e2e reproduction run",
    enabled: true,
  });
  site = { id: crypto.randomUUID(), domain: proxy.origin, username: creds.user.name, authToken: token.token };
  tokenAuth = "Token " + Buffer.from(`${site.username}:${site.authToken}`).toString("base64");
  startMax = (await api("GET", "posts/?limit=1&fields=id", tokenAuth)).results[0]?.id ?? 0;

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
    // The add-on is installed temporarily; across a restart (T-013) it is installed again,
    // and these keep its storage and UUID, as a permanent installation would.
    "extensions.webextensions.keepStorageOnUninstall": true,
    "extensions.webextensions.keepUuidOnUninstall": true,
  };
  const profile = join(work, "profile");
  mkdirSync(profile);
  writeFileSync(
    join(profile, "user.js"),
    Object.entries(prefs)
      .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
      .join("\n"),
  );

  ff = await launch({
    firefox: opts.firefox,
    profile,
    port: Number(opts.port),
    onOutput: (chunk) => output.push(chunk.toString()),
  });
}

// ---------- helpers ----------
let pageTab;
const results = [];
const record = (name, kind, outcome, evidence) => {
  results.push({ name, kind, outcome, evidence });
  console.log(`${outcome.padEnd(16)} ${name}: ${evidence}`);
};
async function configure(extra = {}) {
  const tab = await ff.openTab(`${EXT}/dist/options/index.html`);
  const cfg = { version: 1, sites: [site], selectedSiteId: site.id, timeouts: TIMEOUTS, ...extra };
  await ff.eval(tab, `browser.storage.local.set({ config: ${JSON.stringify(JSON.stringify(cfg))} }).then(() => true)`);
  await ff.close(tab);
}
const showPage = (n) => ff.navigate(pageTab, `${pages.origin}/page/${n}.html`);
let pageNumber = 0;
const freshPage = () => showPage(RUN * 100 + ++pageNumber);

/** Open the popup for the active page, in a background tab, and pick "Upload as content". */
async function openPopup() {
  const tab = await ff.openTab(`${EXT}/dist/popup/index.html`);
  // Up to 30 s: just after Firefox restarts, the page's content script can be slow to answer.
  for (
    let i = 0;
    i < 300 && (await ff.eval(tab, `document.querySelectorAll(".popup-right select option").length`)) < 2;
    i++
  ) {
    await sleep(100);
  }
  if ((await ff.eval(tab, `document.querySelectorAll(".popup-right select option").length`)) < 2) {
    throw new Error("The popup listed no post to import within 30 seconds.");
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
/** Reload the add-on, as after an update: its background page starts again. */
async function reloadAddon() {
  const tab = await ff.openTab(`${EXT}/dist/options/index.html`);
  await ff.eval(tab, `setTimeout(() => browser.runtime.reload(), 100), true`);
  await sleep(3000);
}
/** Quit Firefox and start it again on the same profile, installing the add-on again. */
async function restartFirefox() {
  await ff.quit();
  await sleep(1000);
  ff = await launch({
    firefox: opts.firefox,
    profile: join(work, "profile"),
    port: Number(opts.port),
    onOutput: (chunk) => output.push(chunk.toString()),
  });
  await ff.send("webExtension.install", { extensionData: { type: "path", path: join(work, "ext") } });
  pageTab = (await ff.contexts())[0].context;
}
/** The only fields a stored history entry may have (T-013, ~/history). */
const ENTRY_FIELDS = new Set([
  "v",
  "id",
  "scrapedId",
  "instanceId",
  "kind",
  "site",
  "pageUrl",
  "state",
  "postId",
  "similar",
  "notes",
  "startedAt",
  "updatedAt",
  "revision",
]);

/** What in the stored history is not allowed there: secrets, media addresses, other fields. */
function historyProblems(stored) {
  const text = JSON.stringify(stored);
  const secrets = [site.authToken, tokenAuth.slice(6), "contentToken", "fetchedUrls", "contentUrl", ".png", ".jpg"];
  const fields = [...new Set(stored.flatMap((e) => Object.keys(e)).filter((k) => !ENTRY_FIELDS.has(k)))];
  return [...secrets.filter((s) => text.includes(s)).map(() => "a secret or media address"), ...fields];
}

/** The history the add-on keeps in extension storage, as stored. */
async function storedHistory() {
  const tab = await ff.openTab(`${EXT}/dist/options/index.html`);
  const text = await ff.eval(tab, `browser.storage.local.get("history").then((x) => JSON.stringify(x.history ?? []))`);
  await ff.close(tab);
  return JSON.parse(text);
}
/** Open the popup's History page. */
async function openHistory() {
  const tab = await ff.openTab(`${EXT}/dist/popup/index.html#/history`);
  for (let i = 0; i < 50 && (await ff.eval(tab, `!document.querySelector(".history")`)); i++) await sleep(100);
  await sleep(500);
  return tab;
}
const historyText = (tab) =>
  ff.eval(tab, `(document.querySelector(".history")?.innerText ?? "").trim().replace(/\\s+/g, " ")`);
const newest = async () => (await api("GET", "posts/?limit=1&fields=id,source,tags,checksum", tokenAuth)).results[0];
const rules = (list) => (proxy.state.rules = list);
const uploaded = (text) => /Uploaded post \d+/.test(text);

// ---------- scenarios ----------
// Each scenario is one of T-005's reproductions (IMPORT-001, H1 to H4 and the staging
// message) or a control, and checks the behavior fixed by T-011 (ARCHITECTURE §3a).
const check = (name, kind, ok, evidence) => record(name, kind, ok ? "ok" : "FAILED", evidence);
/** Watch until `done(text)` holds or `seconds` pass. */
async function until(tab, seconds, done) {
  let seen;
  for (let t = 0; t <= seconds; t++) {
    seen = await watch(tab, 0);
    if (done(seen.last)) return { ...seen, at: t };
    await sleep(1000);
  }
  return { ...seen, at: undefined };
}
const similarShown = (text) => /No similar posts found|looks \d+% similar|Post already uploaded/.test(text);

const scenarios = {
  async "import-control"() {
    rules([]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 6);
    check("import-control", "control", uploaded(seen.last), seen.all);
    await ff.close(tab);
  },

  async "close-during-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: TIMEOUTS.write - 3 }]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await sleep(2000);
    await ff.close(tab);
    await sleep((TIMEOUTS.write - 3) * 1000);
    const created = await newest();
    tab = await openPopup();
    const seen = await watch(tab, 3);
    check("close-during-import", "H1", uploaded(seen.last), `post ${created.id}; the reopened popup shows ${seen.all}`);
    await ff.close(tab);
  },

  async "reopen-during-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: TIMEOUTS.write - 2 }]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await sleep(2000);
    await ff.close(tab);
    await sleep(1000);
    tab = await openPopup();
    const first = await messages(tab);
    const seen = await until(tab, 15, uploaded);
    check(
      "reopen-during-import",
      "H1",
      first == "Uploading..." && uploaded(seen.last),
      `on reopening "${first}"; then ${seen.all}`,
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
    // The same file on another page.
    await ff.navigate(pageTab, `${pages.origin}/page/${RUN * 100 + pageNumber}.html?again`);
    tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    check("duplicate-control", "control", /Post already uploaded/.test(seen.last), seen.all);
    await ff.close(tab);
  },

  async "duplicate-warning-after-reopen"() {
    rules([]);
    await freshPage();
    let tab = await openPopup();
    await click(tab, "Import");
    await watch(tab, 3);
    await ff.close(tab);
    await ff.navigate(pageTab, `${pages.origin}/page/${RUN * 100 + pageNumber}.html?again`);
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: 6 }]);
    tab = await openPopup();
    await click(tab, "Import");
    await sleep(1500);
    await ff.close(tab);
    tab = await openPopup();
    const seen = await until(tab, 8, (t) => /Post already uploaded/.test(t));
    check("duplicate-warning-after-reopen", "H1", seen.at !== undefined, `reopened popup shows ${seen.all}`);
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
    const seen = await until(tab, 10, similarShown);
    check("find-similar-after-reopen", "H1", similarShown(seen.last), `reopened popup shows ${seen.all}`);
    await ff.close(tab);
  },

  async "hung-import"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await until(tab, TIMEOUTS.write + 6, (t) => /Outcome unknown/.test(t));
    check("hung-import", "H2", seen.at !== undefined, `deadline ${TIMEOUTS.write} s: ${seen.all}`);
    await ff.close(tab);
  },

  async "hung-find-similar"() {
    rules([{ method: "POST", path: /^\/api\/posts\/reverse-search\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Find similar");
    const seen = await until(tab, TIMEOUTS.search + 6, (t) => /Couldn't reverse search\. .*didn't answer/.test(t));
    check("hung-find-similar", "H2", seen.at !== undefined, `deadline ${TIMEOUTS.search} s: ${seen.all}`);
    await ff.close(tab);
  },

  async "hung-staging"() {
    rules([{ method: "POST", path: /^\/api\/uploads\/?$/, action: "hang" }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await until(tab, TIMEOUTS.write + 6, (t) => /Couldn't upload post\. .*didn't answer/.test(t));
    check("hung-staging", "H2", seen.at !== undefined, `deadline ${TIMEOUTS.write} s: ${seen.all}`);
    await ff.close(tab);
  },

  async "slow-import-control"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: TIMEOUTS.write - 3 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await until(tab, TIMEOUTS.write + 2, uploaded);
    check("slow-import-control", "control", uploaded(seen.last), `answer after ${TIMEOUTS.write - 3} s: ${seen.all}`);
    await ff.close(tab);
  },

  async "pool-failure-after-creation"() {
    rules([{ method: "GET", path: /^\/api\/pools\/?$/, action: "status", status: 500 }]);
    await freshPage();
    const tab = await openPopup();
    await withStore(tab, `post.pools.push({ names: ["e2e_pool_${RUN}"] }); return true;`);
    await click(tab, "Import");
    const seen = await watch(tab, 5);
    const ok =
      uploaded(seen.last) && /Couldn't add the post to the pool/.test(seen.last) && !/Couldn't upload/.test(seen.last);
    check("pool-failure-after-creation", "H3", ok, seen.all);
    await ff.close(tab);
  },

  async "find-similar-without-instance-data"() {
    rules([]);
    await freshPage();
    const t = Date.now();
    const tab = await openPopup();
    // The state the old code met with a silent return, injected.
    await withStore(tab, `post.instanceSpecificData = {}; return true;`);
    await click(tab, "Find similar");
    const seen = await until(tab, 6, similarShown);
    const searched = proxy.since(t).some((l) => l.startsWith("POST /api/posts/reverse-search"));
    check("find-similar-without-instance-data", "H4", searched && similarShown(seen.last), seen.all);
    await ff.close(tab);
  },

  async "failed-import-control"() {
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "status", status: 500 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    check("failed-import-control", "control", /Couldn't upload post\. Injected HTTP 500/.test(seen.last), seen.all);
    await ff.close(tab);
  },

  async "failed-staging-message"() {
    rules([{ method: "POST", path: /^\/api\/uploads\/?$/, action: "status", status: 502 }]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Import");
    const seen = await watch(tab, 4);
    // A gateway's 502 is shown as such (T-011 review round 1), as text, never "[object Object]".
    check("failed-staging-message", "T-005", /Couldn't upload post\. .*returned HTTP 502\./.test(seen.last), seen.all);
    await ff.close(tab);
  },

  async "gateway-error-then-find-similar"() {
    rules([]);
    await freshPage();
    const tab = await openPopup();
    await click(tab, "Find similar");
    const searched = await until(tab, 8, similarShown);
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "status", status: 502 }]);
    await click(tab, "Import");
    const unknown = await until(tab, 8, (t) => /Outcome unknown: .*HTTP 502/.test(t));
    rules([]);
    const t = Date.now();
    await click(tab, "Find similar");
    const again = await until(
      tab,
      8,
      (text) => similarShown(text) && proxy.since(t).some((l) => l.startsWith("POST /api/posts/reverse-search")),
    );
    check(
      "gateway-error-then-find-similar",
      "T-011",
      searched.at !== undefined && unknown.at !== undefined && again.at !== undefined,
      `first search: ${searched.last}; after the 502: ${unknown.last}; search again: ${again.at !== undefined ? "sent" : "not sent"}, ${again.last}`,
    );
    await ff.close(tab);
  },

  async "referrer-only-on-own-fetch"() {
    rules([]);
    await freshPage();
    const tab = await openPopup();
    const referrer = `https://referrer.example/post/${RUN}`;
    // On every entry: the page's image is scraped twice, and the popup's hook takes the
    // first entry with the image's URL.
    await withStore(tab, `popup.posts.forEach((p) => (p.referrer = ${JSON.stringify(referrer)})); return true;`);
    // The page's own request for the image while the popup shows it: neither the popup's
    // hook nor the background's may change its Referer, which is the page.
    const fromTabAt = Date.now();
    const pageUrl = await ff.eval(
      pageTab,
      `fetch("/img/${RUN * 100 + pageNumber}.png", { cache: "no-store" }).then(() => location.href)`,
    );
    const fromTab = pages.requestsSince(fromTabAt).filter((r) => r.method == "GET");
    // The popup's own request for it, as its preview makes, keeps the post's Referer.
    const fromPopupAt = Date.now();
    await ff.eval(
      tab,
      `fetch("${pages.origin}/img/${RUN * 100 + pageNumber}.png", { cache: "no-store" }).then((r) => r.status)`,
    );
    const fromPopup = pages.requestsSince(fromPopupAt).filter((r) => r.method == "GET");
    const t = Date.now();
    await click(tab, "Import");
    const seen = await until(tab, 8, uploaded);
    const images = pages.requestsSince(t);
    const own = images.filter((r) => r.method == "GET" && r.referer == referrer);
    const ok =
      uploaded(seen.last) &&
      own.length == 1 &&
      !images.some((r) => r.marked) &&
      !images.some((r) => r.method == "OPTIONS") &&
      fromTab.length == 1 &&
      fromTab[0].referer == pageUrl &&
      fromPopup.length == 1 &&
      fromPopup[0].referer == referrer;
    check(
      "referrer-only-on-own-fetch",
      "T-011",
      ok,
      `${seen.last}; the page's own request: ${JSON.stringify(fromTab.map(({ referer }) => ({ referer })))}; the popup's: ${JSON.stringify(fromPopup.map(({ referer }) => ({ referer })))}; image requests since Import: ${JSON.stringify(images.map(({ method, referer, marked }) => ({ method, referer, marked })))}`,
    );
    await ff.close(tab);
  },

  async "hung-source-preflight"() {
    rules([]);
    await configure({ autoSearchSimilar: true });
    pages.state.hangHead = true;
    try {
      await freshPage();
      const t = Date.now();
      const tab = await openPopup();
      const seen = await until(tab, TIMEOUTS.fetch * 4 + 6, similarShown);
      const heads = pages.requestsSince(t).filter((r) => r.method == "HEAD").length;
      check(
        "hung-source-preflight",
        "T-011",
        seen.at !== undefined,
        `${heads} unanswered HEAD requests; Find Similar ${seen.at !== undefined ? `shown after ${Math.round((Date.now() - t) / 1000)} s` : "never shown"}: ${seen.last}`,
      );
      await ff.close(tab);
    } finally {
      pages.state.hangHead = false;
      await configure();
    }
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
    check("notifications-follow-the-setting", "control", lists.off == 0 && lists.on == 1, JSON.stringify(lists));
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
    check(
      "tag-import-and-source",
      "T-008",
      typed == "artist" && pageKept && !imagePage.source,
      `typed tag category ${typed}; page post source ${post.source}; image-page post source ${JSON.stringify(imagePage.source)}`,
    );
  },

  async "reload-during-import-then-retry"() {
    // T-013: the add-on reloads while the instance is still creating the post. Reopened,
    // the popup says the outcome is unknown; Check and retry finds the post and uploads
    // nothing (REQ-023, REQ-026).
    const delay = 10;
    rules([{ method: "POST", path: /^\/api\/posts\/?$/, action: "delay", seconds: delay }]);
    const n = RUN * 100 + ++pageNumber;
    await showPage(n);
    const before = (await newest())?.id ?? 0;
    let tab = await openPopup();
    await click(tab, "Import");
    await sleep(2000);
    await reloadAddon();
    await sleep((delay - 1) * 1000);
    rules([]);
    const created = await newest();
    await showPage(n); // the reloaded add-on's content script
    tab = await openPopup();
    const reopened = await watch(tab, 3);
    const label = await ff.eval(
      tab,
      `[...document.querySelectorAll("button")].some((b) => b.innerText.trim() == "Check and retry")`,
    );
    await click(tab, "Check and retry");
    const seen = await until(tab, 20, (t) => /Post already uploaded \(\d+\)/.test(t));
    const after = await newest();
    await ff.close(tab);
    const history = await openHistory();
    const listed = await historyText(history);
    await ff.close(history);
    check(
      "reload-during-import-then-retry",
      "T-013",
      created.id > before &&
        /Outcome unknown: The browser or the add-on restarted/.test(reopened.last) &&
        label &&
        seen.last.includes(`Post already uploaded (${created.id})`) &&
        after.id == created.id &&
        /Already on the instance/.test(listed),
      `post ${created.id} created during the reload; reopened: ${reopened.all}; "Check and retry" shown: ${label}; ` +
        `after it: ${seen.all}; newest post afterwards ${after.id}; history: "${listed.slice(0, 160)}"`,
    );
  },

  async "restart-keeps-history"() {
    // T-013: a finished import is shown again after the browser restarts (REQ-023).
    rules([]);
    const n = RUN * 100 + ++pageNumber;
    await showPage(n);
    let tab = await openPopup();
    await click(tab, "Import");
    const first = await until(tab, 10, uploaded);
    await ff.close(tab);
    await restartFirefox();
    await showPage(n);
    tab = await openPopup();
    const reopened = await watch(tab, 3);
    await ff.close(tab);
    const history = await openHistory();
    const listed = await historyText(history);
    await ff.close(history);
    const id = /Uploaded post (\d+)/.exec(first.last)?.[1];
    check(
      "restart-keeps-history",
      "T-013",
      !!id && reopened.last.includes(`Uploaded post ${id}`) && listed.includes(`Post ${id}`),
      `before the restart: ${first.last}; after it the popup shows ${reopened.all}; history: "${listed.slice(0, 160)}"`,
    );
  },

  async "history-clear"() {
    // T-013: the history view lists operations and clears them (REQ-024). Before clearing,
    // what every earlier scenario stored, failures included, is checked for secrets (REQ-025).
    const tab = await openHistory();
    const before = await historyText(tab);
    const stored = await storedHistory();
    const found = historyProblems(stored);
    await click(tab, "Clear history");
    await click(tab, "Clear");
    await sleep(500);
    const after = await historyText(tab);
    await ff.close(tab);
    const left = (await storedHistory()).length;
    const states = [...new Set(stored.map((e) => e.state))].sort().join(", ");
    check(
      "history-clear",
      "T-013",
      stored.length > 0 &&
        found.length == 0 &&
        /Imported|Failed|Outcome unknown/.test(before) &&
        /No imports or searches yet/.test(after) &&
        left == 0,
      `${stored.length} entries stored (states ${states}), problems: ${found.join(", ") || "none"}; listed as ` +
        `"${before.slice(0, 100)}…"; after clearing: "${after}", ${left} stored`,
    );
  },

  async "choose-image"() {
    // T-014: the page shows two images; the user imports the one the page reader did not take.
    rules([]);
    const n = RUN * 100 + ++pageNumber;
    const other = n + 50;
    await ff.navigate(pageTab, `${pages.origin}/page/${n}.html?also=${other}`);
    let tab = await openPopup();
    await click(tab, "Choose another image");
    for (let i = 0; i < 50 && !(await ff.eval(tab, `!!document.querySelector("#image-choice-list option")`)); i++) {
      await sleep(100);
    }
    const listed = await ff.eval(
      tab,
      `[...document.querySelectorAll("#image-choice-list option")].map((o) => o.text.trim())`,
    );
    const scrapedUrl = await withStore(tab, `return post.contentUrl;`);
    const chosenUrl = await ff.eval(tab, `document.querySelector("#image-choice-list")?.value ?? ""`);
    const chosenN = Number(/\/img\/(\d+)\.png$/.exec(chosenUrl)?.[1]);
    const scrapedN = Number(/\/img\/(\d+)\.png$/.exec(scrapedUrl)?.[1]);
    await click(tab, "Use this image");
    await sleep(1500);
    const chosenShown = await ff.eval(tab, `document.querySelector(".image-choice")?.innerText ?? ""`);
    await click(tab, "Import");
    const seen = await until(tab, 10, uploaded);
    await ff.close(tab);
    const post = await newest();
    const right =
      [n, other].includes(chosenN) &&
      [n, other].includes(scrapedN) &&
      chosenN != scrapedN &&
      post.checksum == sha1(png(chosenN));
    const noImageSource = !(post.source ?? "").includes("/img/");

    // Reopened, the popup shows the import with the image it used.
    tab = await openPopup();
    const reopened = await watch(tab, 3);
    const reopenedChoice = await ff.eval(tab, `document.querySelector(".image-choice")?.innerText ?? ""`);
    const reopenedImage = await withStore(tab, `return post.contentUrl;`);

    // An address that is not an image is refused with a message the user can act on.
    await click(tab, "Choose another image");
    await ff.eval(
      tab,
      `(() => { const i = document.querySelector("#image-choice-address");
        i.value = "file:///etc/hostname"; i.dispatchEvent(new Event("input")); return true; })()`,
    );
    await click(tab, "Use this address");
    await sleep(500);
    const refused = await ff.eval(tab, `document.querySelector(".image-choice-error")?.innerText ?? ""`);
    await ff.eval(
      tab,
      `(() => { const i = document.querySelector("#image-choice-address");
        i.value = "/img/missing.png"; i.dispatchEvent(new Event("input")); return true; })()`,
    );
    await click(tab, "Use this address");
    await sleep(2500);
    const unreachable = await ff.eval(tab, `document.querySelector(".image-choice-error")?.innerText ?? ""`);
    await ff.close(tab);

    check(
      "choose-image",
      "T-014",
      listed.length == 1 &&
        /an image you chose/.test(chosenShown) &&
        uploaded(seen.last) &&
        right &&
        noImageSource &&
        uploaded(reopened.last) &&
        /an image you chose/.test(reopenedChoice) &&
        reopenedImage == chosenUrl &&
        /Only http and https/.test(refused) &&
        /Couldn't load the image at this address/.test(unreachable),
      `page reader took image ${scrapedN}; listed ${JSON.stringify(listed)}; chose image ${chosenN}; ` +
        `then "${chosenShown.replace(/\s+/g, " ")}"; ${seen.all}; post ${post.id} ` +
        `stores the ${right ? "chosen" : "WRONG"} file, source ${JSON.stringify(post.source)}; reopened: ` +
        `${reopened.all}, image ${reopenedImage.split("/").pop()}; "file:" address: "${refused}"; ` +
        `missing image: "${unreachable}"`,
    );
  },
};

// ---------- run ----------
try {
  await setUp();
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
  // No scraped, content or fetched address of the test pages (T-016).
  const addressLines = console_.split("\n").filter((line) => line.includes(`${pages.origin}/`));
  const addresses = addressLines.length;
  if (process.env.SHOW_ADDRESS_LINES)
    for (const line of addressLines.slice(0, 40)) console.log(`  console: ${line.slice(0, 220)}`);
  // What the history keeps after every scenario, failures included (REQ-025).
  const storedEntries = await storedHistory();
  const found = historyProblems(storedEntries);
  record(
    "no-secret-in-history",
    "verify",
    found.length ? "FAILED" : "ok",
    `${JSON.stringify(storedEntries).length} characters of stored history checked` +
      (found.length ? `; found: ${found.join(", ")}` : ""),
  );
  record(
    "no-token-in-console",
    "verify",
    leaked ? "FAILED" : "ok",
    `${console_.split("\n").length} lines of browser output checked`,
  );
  record(
    "no-address-in-console",
    "verify",
    addresses ? "FAILED" : "ok",
    `${console_.split("\n").length} lines of browser output checked` +
      (addresses ? `; ${addresses} name a test page's address` : ""),
  );
} catch (ex) {
  failed = true;
  console.log(`HARNESS ERROR    setup: ${ex.message}`);
} finally {
  // Each step runs whatever failed before it; the token and the profile go last but always.
  if (proxy) proxy.state.rules = [];
  await cleanupStep("quit Firefox", () => ff?.quit());
  const admin = basic("admin");
  let deleted = 0;
  let tags = [];
  if (startMax !== undefined) {
    // Delete only posts made from this run's generated files, then this run's tags.
    await cleanupStep("delete this run's posts", async () => {
      const mine = (await api("GET", `posts/?query=id-min:${startMax + 1}&limit=100&fields=id,version,checksum`, admin))
        .results;
      for (const post of mine.filter((p) => pages.served.has(p.checksum))) {
        await cleanupStep(`delete post ${post.id}`, () =>
          api("DELETE", `post/${post.id}`, admin, { version: post.version }),
        );
        deleted++;
      }
    });
    await cleanupStep("delete this run's tags", async () => {
      tags = (await api("GET", `tags/?query=e2e_*_${RUN}&limit=100&fields=names,version`, admin)).results;
      for (const tag of tags) {
        await cleanupStep("delete a tag", () =>
          api("DELETE", `tag/${encodeURIComponent(tag.names[0])}`, admin, { version: tag.version }),
        );
      }
    });
  }
  if (token) {
    await cleanupStep("revoke the run's token", () =>
      api("DELETE", `user-token/${encodeURIComponent(creds.user.name)}/${token.token}`, basic("user"), {
        version: token.version,
      }),
    );
  }
  pages?.close();
  proxy?.close();
  if (work) await cleanupStep("remove the profile", () => rmSync(work, { recursive: true, force: true }));
  console.log(
    `cleanup: deleted ${deleted} posts and ${tags.length} tags made by this run${token ? ", and its token" : ""}`,
  );
}
process.exit(failed || results.some((r) => r.outcome == "FAILED") ? 1 : 0);
