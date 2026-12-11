import axios, { AxiosRequestConfig, CancelToken } from "axios";
import { isEqual } from "lodash";
import {
  TagsResult,
  TagCategoriesResult,
  Post,
  Tag,
  ImageSearchResult,
  TagFields,
  TemporaryFileUploadResult,
  UpdatePostRequest,
  PoolsResult,
  PoolFields,
  Pool,
  UpdatePoolRequest,
} from "./models";
import { ScrapedPostDetails, SzuruSiteConfig, RequestTimeouts, defaultTimeouts } from "~/models";
import { UploadMode } from "neo-scraper";
import { tagPath } from "./paths";
import { requestError } from "./errors";

type Deadline = keyof RequestTimeouts;

/**
 * A 1:1 wrapper around the szurubooru API.
 *
 * @class SzuruWrapper
 */
export default class SzurubooruApi {
  baseUrl: string;
  apiUrl: string;
  username: string;
  authToken: string;
  /** Request deadlines in seconds (ARCHITECTURE §3a). */
  timeouts: RequestTimeouts;

  private readonly baseHeaders = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  /**
   * Creates an instance of SzuruWrapper.
   * @param {string} baseUrl
   * @memberof SzuruWrapper
   */
  constructor(baseUrl: string, username: string, authToken: string, timeouts: Partial<RequestTimeouts> = {}) {
    const x = baseUrl.replace(/\/+$/, ""); // Trim trailing slashes, to make sure we only have one
    this.baseUrl = x + "/";
    this.apiUrl = x + "/api/";
    this.username = username;
    this.authToken = authToken;
    this.timeouts = { ...defaultTimeouts, ...timeouts };
  }

  async getInfo(): Promise<any> {
    return (await this.apiGet("info")).data;
  }

  async getPost(id: number): Promise<Post> {
    return (await this.apiGet("post/" + id)).data;
  }

  async getTag(name: string): Promise<Tag> {
    return (await this.apiGet(tagPath(name))).data;
  }

  async updateTag(tag: Tag): Promise<any> {
    return (await this.apiPut(tagPath(tag.names[0]), tag)).data;
  }

  async updatePost(id: number, updateRequest: UpdatePostRequest): Promise<Post> {
    return (await this.apiPut("post/" + id, updateRequest)).data;
  }

  async getTags(
    query: string,
    offset = 0,
    limit = 100,
    fields?: TagFields[],
    cancelToken?: CancelToken,
  ): Promise<TagsResult> {
    const params = new URLSearchParams();
    params.append("offset", offset.toString());
    params.append("limit", limit.toString());

    if (fields && fields.length > 0) params.append("fields", fields.join());
    if (query) params.append("query", query);

    return (await this.apiGet("tags?" + params.toString(), {}, cancelToken)).data;
  }

  async getTagCategories(): Promise<TagCategoriesResult> {
    return (await this.apiGet("tag-categories")).data;
  }

  /**
   * `tagTypes`, when given, goes with the tags to an instance that imports tags; `withTags`
   * false sends no scraped tags (an instance that turned tag import off, or whose setting
   * could not be read).
   */
  async createPost(
    post: ScrapedPostDetails,
    contentToken?: string,
    options: { withTags?: boolean; tagTypes?: Record<string, string | null>; source?: string } = {},
  ): Promise<Post & { tagImport?: unknown }> {
    const obj = <any>{
      tags: options.withTags === false ? [] : post.tags.map((x) => x.names[0]),
      safety: post.rating,
      source: options.source ?? post.source,
      notes: post.notes,
    };

    if (options.tagTypes && options.withTags !== false) {
      obj.tagTypes = options.tagTypes;
    }

    if (contentToken) {
      obj.contentToken = contentToken;
    } else {
      obj.contentUrl = post.contentUrl;
    }

    console.log(`Creating a post from ${contentToken ? "an uploaded file" : "a URL"} with ${obj.tags.length} tags`);

    return (await this.apiPost("posts", obj, {}, "write")).data;
  }

  async createPool(name: string, category: string, posts?: number[]): Promise<Pool> {
    const obj = <any>{
      names: [name],
      category,
    };

    if (posts) {
      obj.posts = posts;
    }

    return (await this.apiPost("pool", obj)).data;
  }

  async getPools(
    query?: string,
    offset = 0,
    limit = 100,
    fields?: PoolFields[],
    cancelToken?: CancelToken,
  ): Promise<PoolsResult> {
    const params = new URLSearchParams();
    params.append("offset", offset.toString());
    params.append("limit", limit.toString());

    if (fields && fields.length > 0) params.append("fields", fields.join());
    if (query) params.append("query", query);

    return (await this.apiGet("pools?" + params.toString(), {}, cancelToken)).data;
  }

  async updatePool(id: number, updateRequest: UpdatePoolRequest): Promise<Pool> {
    return (await this.apiPut("pool/" + id, updateRequest)).data;
  }

  /** The IDs of the posts a query finds, at most `limit` (T-013's retry). */
  async findPostIds(query: string, limit = 10): Promise<number[]> {
    const params = new URLSearchParams({ query, limit: String(limit), fields: "id" });
    const results = (await this.apiGet("posts/?" + params.toString())).data?.results;
    return Array.isArray(results)
      ? results.map((x: { id?: unknown }) => x.id).filter((x): x is number => typeof x == "number")
      : [];
  }

  async reverseSearch(contentUrl: string): Promise<ImageSearchResult> {
    const obj = { contentUrl };
    return (await this.apiPost("posts/reverse-search", obj)).data;
  }

  async reverseSearchToken(contentToken: string): Promise<ImageSearchResult> {
    const obj = { contentToken };
    return (await this.apiPost("posts/reverse-search", obj, {}, "search")).data;
  }

  /** `fetchHeaders` go with the browser's fetch of the content, in "content" mode only. */
  async uploadTempFile(
    contentUrl: string,
    uploadMode: UploadMode,
    onFetch?: (finalUrl: string, redirected: boolean) => void,
    fetchHeaders?: Record<string, string>,
  ): Promise<TemporaryFileUploadResult> {
    // For some sources we need to download the image to the client and then upload it to szurubooru.
    // We can't just pass the contentUrl because that would trigger the bot/hotlink protection.

    if (uploadMode == "content") {
      console.log("Upload from content");
      return this.uploadTempFileFromContent(contentUrl, onFetch, fetchHeaders);
    } else {
      console.log("Upload from URL");
      return this.uploadTempFileFromUrl(contentUrl);
    }
  }

  async uploadTempFileFromUrl(contentUrl: string): Promise<TemporaryFileUploadResult> {
    const obj = { contentUrl };
    return (await this.apiPost("uploads", obj, {}, "write")).data;
  }

  async uploadTempFileFromContent(
    contentUrl: string,
    onFetch?: (finalUrl: string, redirected: boolean) => void,
    fetchHeaders?: Record<string, string>,
  ): Promise<TemporaryFileUploadResult> {
    let content: Blob;
    try {
      const response = await fetch(contentUrl, {
        signal: AbortSignal.timeout(this.timeouts.fetch * 1000),
        headers: fetchHeaders,
      });
      onFetch?.(response.url, response.redirected);
      content = await response.blob();
    } catch (ex) {
      throw requestError(ex, this.timeouts.fetch, "The source site");
    }

    const fullUrl = this.apiUrl + "uploads";

    const formData = new FormData();
    formData.append("content", content);

    const config: AxiosRequestConfig = {
      method: "POST",
      url: fullUrl,
      data: formData,
    };

    config.headers = { ...this.baseHeaders, "Content-Type": "multipart/form-data" };
    return (await this.execute(config, "write")).data;
  }

  static createFromConfig(siteConfig: SzuruSiteConfig, timeouts?: Partial<RequestTimeouts>): SzurubooruApi {
    return new SzurubooruApi(siteConfig.domain, siteConfig.username, siteConfig.authToken, timeouts);
  }

  static createUpdatePostRequest(orig: Post, newPost: Post /*, anonymous = false*/) {
    const detail = <UpdatePostRequest>{ version: newPost.version };

    // Send only changed fields to avoid user privilege violation
    // if (anonymous === true) {
    //   detail.anonymous = true;
    // }

    if (orig.safety != newPost.safety) {
      detail.safety = newPost.safety;
    }

    if (orig.source != newPost.source) {
      detail.source = newPost.source;
    }

    const oldTags = orig.tags.map((x) => x.names[0]);
    const newTags = newPost.tags.map((x) => x.names[0]);
    if (isEqual(oldTags, newTags) == false) {
      detail.tags = newTags;
    }

    return detail;
  }

  private async apiGet(url: string, additionalHeaders: any = {}, cancelToken?: CancelToken): Promise<any> {
    const fullUrl = this.apiUrl + url;
    const config: AxiosRequestConfig = {
      method: "GET",
      url: fullUrl,
      cancelToken,
    };

    config.headers = { ...this.baseHeaders, ...additionalHeaders };
    return this.execute(config);
  }

  private async apiPost(
    url: string,
    data: any,
    additionalHeaders: any = {},
    deadline: Deadline = "read",
  ): Promise<any> {
    const fullUrl = this.apiUrl + url;
    const config: AxiosRequestConfig = {
      method: "POST",
      url: fullUrl,
      data: data,
    };

    config.headers = { ...this.baseHeaders, ...additionalHeaders };
    return this.execute(config, deadline);
  }

  private async apiPut(url: string, data: any, additionalHeaders: any = {}): Promise<any> {
    const fullUrl = this.apiUrl + url;
    const config: AxiosRequestConfig = {
      method: "PUT",
      url: fullUrl,
      data: data,
    };

    config.headers = { ...this.baseHeaders, ...additionalHeaders };
    return this.execute(config);
  }

  private async execute(config: AxiosRequestConfig, deadline: Deadline = "read"): Promise<any> {
    const seconds = this.timeouts[deadline];
    config.timeout = seconds * 1000;
    if (this.username && this.authToken) {
      const token = "Token " + btoa(`${this.username}:${this.authToken}`);
      if (!config.headers) config.headers = {};
      config.headers["Authorization"] = token;
    }

    try {
      return await axios(config);
    } catch (ex: unknown) {
      // The instance's own error, or a plain one when it gave no answer in time or at all.
      throw requestError(ex, seconds);
    }
  }
}
