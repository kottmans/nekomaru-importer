import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inspect } from "node:util";
import { createApp } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import SzurubooruApi from "~/api";
import type { UpdatePostRequest } from "~/api/models";
import { CANCELED, REQUEST_FAILED } from "~/api/errors";
import { describeError } from "~/logging";
import { logUnhandledError, setupApp } from "~/logic/common-setup";
import type { ScrapedPostDetails } from "~/models";
import { cfg, usePopupStore } from "~/stores";
import MergePost from "~/popup/pages/MergePost.vue";

// A failed request must never reach the console with its request configuration, which holds
// the Authorization header (T-006-F002). The real API client runs here, over Axios with only
// its network adapter replaced, so the errors are the ones Axios itself builds.

const sent = vi.hoisted(() => ({ commands: [] as { name: string; data: any }[] }));

vi.hoisted(() => {
  const browserFake = {
    runtime: {
      sendMessage: async (cmd: { name: string; data: unknown }) => {
        sent.commands.push(JSON.parse(JSON.stringify(cmd)));
      },
      onMessage: { addListener: () => undefined },
    },
    storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } },
  };
  (globalThis as Record<string, unknown>).browser = browserFake;
  (globalThis as Record<string, unknown>).__browserFake = browserFake;
});

vi.mock("webextension-polyfill", () => {
  const fake = (globalThis as Record<string, unknown>).__browserFake as Record<string, unknown>;
  return { ...fake, default: fake };
});

const TOKEN = "synthetic-token-marker";
const ENCODED = btoa(`user:${TOKEN}`);
const SITE = "00000000-0000-4000-8000-000000000000";
const DOMAIN = "https://booru.example";

type Answer = { status: number; data: unknown } | "no response";

/** The answer each request gets, by "<METHOD> <path>"; anything else gets HTTP 500. */
let answers: Record<string, Answer> = {};
/** The Authorization header of each request the adapter saw. */
let seenAuthorization: unknown[] = [];

function adapter(config: InternalAxiosRequestConfig) {
  seenAuthorization.push(config.headers?.Authorization);
  const path = new URL(config.url!).pathname;
  const answer = answers[`${config.method?.toUpperCase()} ${path}`] ?? { status: 500, data: "<html>Error</html>" };
  if (answer == "no response") {
    // As Axios reports a request it could not make, with its configuration.
    return Promise.reject(new AxiosError("Bad option", AxiosError.ERR_BAD_OPTION, config));
  }
  const response = { status: answer.status, statusText: "", data: answer.data, headers: {}, config, request: {} };
  if (answer.status >= 200 && answer.status < 300) return Promise.resolve(response);
  return Promise.reject(
    new AxiosError(
      `Request failed with status code ${answer.status}`,
      AxiosError.ERR_BAD_RESPONSE,
      config,
      { responseURL: config.url },
      response,
    ),
  );
}

/** Everything a value holds, non-enumerable properties included, as the console could show it. */
function leaks(value: unknown) {
  const text = inspect(value, { showHidden: true, depth: null, getters: true });
  return text.includes(TOKEN) || text.includes(ENCODED);
}

async function failure(request: Promise<unknown>) {
  try {
    await request;
  } catch (ex) {
    return ex;
  }
  throw new Error("The request did not fail.");
}

const consoleCalls: unknown[][] = [];

beforeEach(() => {
  answers = {};
  seenAuthorization = [];
  consoleCalls.length = 0;
  axios.defaults.adapter = adapter;
  for (const method of ["log", "info", "warn", "error", "debug", "dir", "trace"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      consoleCalls.push(args);
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const api = () => new SzurubooruApi(DOMAIN, "user", TOKEN);

describe("the API client's request errors (T-006-F002)", () => {
  it("turns an unexpected status into a request error without the request", async () => {
    const error = await failure(api().getPost(7));

    expect(seenAuthorization).toEqual([`Token ${ENCODED}`]);
    expect((error as { isAxiosError?: unknown }).isAxiosError).toBeUndefined();
    expect(Object.keys(error as object)).toEqual(["name", "title", "description"]);
    expect(error).toMatchObject({ name: REQUEST_FAILED, description: "The instance answered HTTP 500." });
    expect(leaks(error)).toBe(false);
    expect(describeError(error)).toBe(`${REQUEST_FAILED}: GET ${DOMAIN}/api/post/7 failed: HTTP 500`);
  });

  it("does the same for a JSON answer that is not the instance's error", async () => {
    answers["PUT /api/post/7"] = { status: 418, data: { detail: "teapot", echoed: TOKEN } };

    const error = await failure(api().updatePost(7, { version: 1 } as UpdatePostRequest));

    expect(error).toMatchObject({ name: REQUEST_FAILED, description: "The instance answered HTTP 418." });
    expect(leaks(error)).toBe(false);
  });

  it("does the same for a request Axios could not make", async () => {
    answers["POST /api/posts/reverse-search"] = "no response";

    const error = await failure(api().reverseSearch("https://a.example/1.png"));

    expect(error).toMatchObject({ name: REQUEST_FAILED, description: "The request to the instance failed." });
    expect(leaks(error)).toBe(false);
  });

  it("names a cancelled request, without the request", async () => {
    const source = axios.CancelToken.source();
    source.cancel();

    const error = await failure(api().getTags("a*", 0, 10, [], source.token));

    expect(error).toMatchObject({ name: CANCELED });
    expect(leaks(error)).toBe(false);
  });

  it("keeps the instance's own error", async () => {
    const answer = { name: "PostNotFoundError", title: "Not found", description: "Post 7 not found." };
    answers["GET /api/post/7"] = { status: 404, data: answer };

    const error = await failure(api().getPost(7));

    expect(error).toEqual(answer);
    expect(leaks(error)).toBe(false);
  });
});

function scraped(): ScrapedPostDetails {
  return {
    id: "scraped",
    key: "page\nmedia\nname",
    name: "[test] Post",
    tags: [],
    pools: [],
    notes: [],
    contentUrl: "https://cdn.example/a.png",
    pageUrl: "https://site.example/posts/1",
    rating: "safe",
    source: "https://site.example/posts/1",
    uploadMode: "url",
    instanceSpecificData: { [SITE]: {} },
    fetchedUrls: ["https://cdn.example/a.png"],
    fetchChainIncomplete: false,
  } as unknown as ScrapedPostDetails;
}

async function openMerge() {
  const pop = usePopupStore();
  pop.posts.splice(0, pop.posts.length, scraped());
  pop.selectedPostId = "scraped";
  const wrapper = mount(MergePost, {
    props: { siteId: SITE, postId: 12 },
    global: {
      stubs: {
        PopupSection: { template: "<div><slot /></div>" },
        CompactTags: true,
        TagInput: true,
        PostContentDisplay: true,
        FontAwesomeIcon: true,
      },
      mocks: { $router: { back: () => undefined } },
      // Vue's development build rethrows an error no component handled; its production
      // build writes the error object to the console, as here.
      config: { errorHandler: (err: unknown) => console.error(err) },
    },
  });
  await flushPromises();
  return wrapper;
}

describe("the merge popup's request failures (T-006-F002)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sent.commands = [];
    cfg.value.sites = [{ id: SITE, domain: DOMAIN, username: "user", authToken: TOKEN }] as never;
    cfg.value.selectedSiteId = SITE;
    cfg.value.merge.appendSource = false;
    cfg.value.merge.addMissingTags = false;
    cfg.value.merge.mergeSafety = false;
  });

  it("shows a failed post load and logs only its description", async () => {
    const wrapper = await openMerge();

    expect(seenAuthorization).toEqual([`Token ${ENCODED}`]);
    expect(wrapper.text()).toContain("Couldn't load post 12. The instance answered HTTP 500.");
    expect(consoleCalls.length).toBeGreaterThan(0);
    expect(leaks(consoleCalls)).toBe(false);
  });

  it("shows a failed staging and logs only its description", async () => {
    answers["GET /api/post/12"] = {
      status: 200,
      data: { id: 12, version: 3, source: "", safety: "safe", tags: [], canvasWidth: 1, canvasHeight: 1 },
    };
    const wrapper = await openMerge();
    consoleCalls.length = 0;

    await wrapper
      .findAll("button")
      .find((b) => b.text() == "Merge changes")!
      .trigger("click");
    await flushPromises();

    expect(seenAuthorization).toHaveLength(2);
    expect(wrapper.text()).toContain("Couldn't upload content. The instance answered HTTP 500.");
    expect(sent.commands).toEqual([]);
    expect(consoleCalls.length).toBeGreaterThan(0);
    expect(leaks(consoleCalls)).toBe(false);
  });
});

describe("unhandled component errors (T-006-F002)", () => {
  it("are logged as their description only, in every extension page", () => {
    const app = createApp({});
    setupApp(app);
    expect(app.config.errorHandler).toBe(logUnhandledError);

    const raw = new AxiosError("Request failed with status code 500", AxiosError.ERR_BAD_RESPONSE, {
      method: "get",
      url: `${DOMAIN}/api/post/7`,
      headers: { Authorization: `Token ${ENCODED}` },
    } as unknown as InternalAxiosRequestConfig);
    logUnhandledError(raw);

    expect(consoleCalls).toEqual([[`Unhandled error: GET ${DOMAIN}/api/post/7 failed: ERR_BAD_RESPONSE`]]);
  });
});
