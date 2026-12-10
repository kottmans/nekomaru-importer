import { describe, expect, it } from "vitest";
import { describeCommand, describeError } from "~/logging";
import { requestError } from "~/api/errors";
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

  it("uses only a szurubooru error's name, never its title or description", () => {
    const text = describeError({ name: "AuthError", title: `Title ${TOKEN}`, description: `Echoed ${TOKEN}` });

    expect(text).toBe("AuthError");
  });

  it("never uses an error's message", () => {
    expect(describeError(new TypeError(`Failed to fetch https://a.example/?k=${TOKEN}`))).toBe("TypeError");
    expect(describeError(Object.assign(new Error(TOKEN), { name: "Error" }))).toBe("Error");
    expect(describeError(axiosError({ message: `Request failed ${TOKEN}` }))).toBe(
      "POST https://booru.example/api/posts failed: no response",
    );
  });

  it("drops a name or code that is not an identifier", () => {
    expect(describeError({ name: `Bad ${TOKEN}`, description: "x" })).toBe("Unknown error");
    expect(describeError(`plain text ${TOKEN}`)).toBe("Unknown error");
    expect(describeError(axiosError({ code: `E ${TOKEN}` }))).toBe(
      "POST https://booru.example/api/posts failed: no response",
    );
  });

  it("names the request an instance error answered, without the answer's text", () => {
    const answer = { name: "PostAlreadyUploadedError", title: "Duplicate", description: `Echoed: ${TOKEN}` };
    const error = requestError(axiosError({ response: { status: 409, data: answer } }), 30);

    const text = describeError(error);

    expect(text).toBe("PostAlreadyUploadedError: POST https://booru.example/api/posts failed: HTTP 409");
    expect(leaks(text)).toBe(false);
    // What the popup shows is still the instance's own message.
    expect(getErrorMessage(error)).toBe(`Echoed: ${TOKEN}`);
    expect(Object.keys(error as object)).toEqual(["name", "title", "description"]);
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
