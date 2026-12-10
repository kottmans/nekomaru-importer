import { describe, expect, it } from "vitest";
import { describeCommand, describeError } from "~/logging";
import { getErrorMessage } from "~/utils";

const TOKEN = "synthetic-token-marker";
const AUTHORIZATION = "Token " + btoa(`user:${TOKEN}`);

function axiosError(extra: Record<string, unknown>) {
  return {
    isAxiosError: true,
    name: "AxiosError",
    message: "Request failed",
    config: {
      method: "post",
      url: `https://booru.example/api/posts?secret=${TOKEN}`,
      headers: { Authorization: AUTHORIZATION },
      data: JSON.stringify({ authToken: TOKEN }),
    },
    request: { _header: `Authorization: ${AUTHORIZATION}` },
    ...extra,
  };
}

function leaks(output: string) {
  return output.includes(TOKEN) || output.includes(btoa(`user:${TOKEN}`));
}

describe("describeError", () => {
  it("names the method, endpoint and status of a failed request, without its headers", () => {
    const text = describeError(axiosError({ response: { status: 502, data: "<html>Bad gateway</html>" } }));

    expect(text).toBe("POST https://booru.example/api/posts failed: HTTP 502");
    expect(leaks(text)).toBe(false);
  });

  it("names the failure of a request that got no response", () => {
    const text = describeError(axiosError({ code: "ERR_NETWORK", message: "Network Error" }));

    expect(text).toBe("POST https://booru.example/api/posts failed: ERR_NETWORK");
    expect(leaks(text)).toBe(false);
  });

  it("uses a szurubooru error's name and description", () => {
    expect(describeError({ name: "AuthError", title: "Not authorized", description: "Insufficient privileges." })).toBe(
      "AuthError: Insufficient privileges.",
    );
  });

  it("uses an error's message", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toBe("TypeError: Failed to fetch");
  });

  it("never throws, whatever it is given", () => {
    const unreadable = new Proxy(
      {},
      {
        get() {
          throw new Error("unreadable");
        },
      },
    );
    for (const value of [null, undefined, 0, "", "plain text", {}, unreadable]) {
      expect(typeof describeError(value)).toBe("string");
    }
  });
});

describe("describeCommand", () => {
  it("gives only the command's name", () => {
    const cmd = { name: "upload_post", data: { selectedSite: { authToken: TOKEN, username: "user" } } };

    expect(describeCommand(cmd)).toBe("upload_post");
    expect(describeCommand(null)).toBe("unnamed command");
  });
});

describe("getErrorMessage", () => {
  it("gives a description, then a message, as text", () => {
    expect(getErrorMessage({ description: "Bad content." })).toBe("Bad content.");
    expect(getErrorMessage(axiosError({ message: "Network Error" }))).toBe("Network Error");
  });

  it("never returns the error object itself", () => {
    for (const value of [null, undefined, 42, {}, { config: { headers: { Authorization: AUTHORIZATION } } }]) {
      const message = getErrorMessage(value);
      expect(message).toBe("Unknown error");
      expect(leaks(message)).toBe(false);
    }
  });
});
