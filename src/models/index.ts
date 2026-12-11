import { BooruTypes, ContentType, ScrapedNote, ScrapedPost, ScrapedTag, UploadMode } from "neo-scraper";
import { MicroTag, Pool, Tag, UpdatePostRequest } from "~/api/models";

export class TagDetails {
  public implications: TagDetails[] = [];

  constructor(
    public names: string[],
    public category?: string,
    public usages?: number,
  ) {}

  get name() {
    return this.names[0];
  }

  static fromTag(tag: Tag) {
    const x = new TagDetails(tag.names, tag.category, tag.usages);

    if (tag.implications) {
      x.implications = tag.implications.map((y) => TagDetails.fromMicroTag(y));
    }

    return x;
  }

  static fromMicroTag(tag: MicroTag) {
    return new TagDetails(tag.names, tag.category, tag.usages);
  }

  static fromScapedTag(tag: ScrapedTag): TagDetails {
    return new TagDetails([tag.name], tag.category);
  }
}

export class PoolDetails {
  constructor(
    public names: string[],
    public category?: string,
    public postCount?: number,
  ) {}

  get name() {
    return this.names[0];
  }

  static fromPool(pool: Pool) {
    return new PoolDetails(pool.names, pool.category, pool.postCount);
  }
}

export class InstanceSpecificData {
  contentToken?: string;
  genericError?: string;
  reverseSearchResult?: SimpleImageSearchResult;
  uploadState?: PostUploadInfo;
  /** Find Similar's state, as the background page reports it (T-011). */
  similarState?: "searching" | "done" | "error";
  /** The revision of the last operation record applied (see ~/operations). */
  revision?: number;
}

type MappedInstanceSpecificData = {
  [key: string]: InstanceSpecificData;
};

export class ScrapedPostDetails {
  id = window.crypto.randomUUID();
  /**
   * The same on every scrape of the same page: the background page keeps operations under
   * it, so that a reopened popup finds them (see ~/operations).
   */
  key = "";
  /** The key from the scrape; `key` changes when the user chooses another image (T-014). */
  scrapedKey = "";
  /** The image the user chose in place of the scraped one (see ~/imageChoice). */
  chosenContentUrl?: string;
  /** What the page reader found, while another image is chosen. */
  scraped?: import("~/imageChoice").ScrapedContent;
  name = "";
  tags: TagDetails[] = [];
  pools: PoolDetails[] = [];
  notes: ScrapedNote[];
  contentUrl: string;
  extraContentUrl: string | undefined;
  contentSize: number | undefined;
  pageUrl: string;
  contentType: ContentType;
  contentSubType: string | undefined;
  rating: BooruTypes.SafetyRating;
  source;
  uploadMode: UploadMode;
  referrer?: string;
  resolution?: [number, number];
  instanceSpecificData: MappedInstanceSpecificData = {};
  /** Every URL requested or reached for the content (see ~/attribution). */
  fetchedUrls: string[] = [];
  /** Set when a content fetch was redirected through hops that could not be seen. */
  fetchChainIncomplete = false;

  constructor(post: ScrapedPost) {
    this.contentUrl = post.contentUrl;
    this.extraContentUrl = post.extraContentUrl;
    // this.contentSize = post.contentSize;
    this.pageUrl = post.pageUrl;
    this.contentType = post.contentType;
    this.rating = post.rating;
    this.source = post.sources.join("\n");
    this.fetchedUrls = [post.contentUrl, post.extraContentUrl].filter((x): x is string => !!x);
    this.referrer = post.referrer;
    this.tags = post.tags.map((x) => TagDetails.fromScapedTag(x));
    this.notes = post.notes;
    this.resolution = post.resolution;
    this.uploadMode = post.uploadMode;
  }
}

export interface SimpleImageSearchResult {
  exactPostId?: number;
  similarPosts: SimpleSimilarPost[];
}

export interface SimpleSimilarPost {
  distance: number;
  postId: number;
}

export class SimilarPostInfo {
  constructor(
    public readonly id: number,
    public readonly percentage: number,
  ) {}
}

/** "unknown": the instance did not answer post creation, so the post may exist (REQ-015). */
export type PostUploadState = "uploading" | "uploaded" | "error" | "unknown";

export class PostUploadInfo {
  state: PostUploadState = "uploading";
  error?: string;
  instancePostId?: number;
  updateTagsState?: {
    /** Tags planned to move to their source category. */
    total: number;
    /** Planned tags looked up and checked so far. */
    current?: number;
    /** Tags actually moved, set when the step finishes. */
    totalChanged?: number;
    /** Planned tags left as they are, because they or the instance changed. */
    unchanged?: number;
    /** Why setting categories stopped early. The post itself is uploaded. */
    error?: string;
  };
  /** The instance's report, when it imported the tags with their types (T-008). */
  tagImport?: import("~/tagImport").TagImportReport;
  /** Set when the instance's tag import setting could not be read. */
  tagImportUnknown?: boolean;
  /** Pools the post could not be added to, after it was created. */
  poolsError?: string;
  /** Set while a retry looks for the post before uploading again (T-013). */
  checking?: boolean;
  /** A retry's checks need the user to decide before uploading (T-013). */
  retry?: {
    reason: "unchecked" | "source";
    /** Posts with this source. */
    postIds: number[];
    /** Why the file could not be looked for. */
    contentError?: string;
    sourceFailed: boolean;
  };
  /** Said with the result of a retry that uploaded. */
  retryNote?: string;
}

/** Request deadlines in seconds (ARCHITECTURE §3a). Stored settings without an options UI. */
export interface RequestTimeouts {
  /** Instance reads and small writes. */
  read: number;
  /** The reverse search. */
  search: number;
  /** File staging and post creation, which may make the instance download a file. */
  write: number;
  /** Fetching the content from the source site to stage it. */
  fetch: number;
}

export const defaultTimeouts: RequestTimeouts = { read: 30, search: 120, write: 300, fetch: 120 };

export type BrowserCommandName =
  | "grab_post"
  | "upload_post"
  | "set_post_upload_info"
  | "set_exact_post_id"
  | "update_post"
  | "set_post_update_info"
  | "fetch"
  | "find_similar"
  | "get_operations"
  | "retry_upload"
  | "get_history"
  | "clear_history"
  | "list_images"
  | "operation_updated";

export class BrowserCommand<T = any> {
  name: BrowserCommandName;
  data?: T;

  constructor(name: BrowserCommandName, data?: T) {
    this.name = name;
    this.data = data;
  }
}

export class PostUploadCommandData {
  constructor(
    public readonly post: ScrapedPostDetails,
    public readonly selectedSite: SzuruSiteConfig,
    public readonly sendNotifications: boolean,
    public readonly setTagCategories: boolean = true,
    public readonly timeouts?: RequestTimeouts,
  ) {}
}

/** A retry the user started (T-013); `confirmed` is the "Upload anyway" after the checks. */
export class RetryUploadCommandData extends PostUploadCommandData {
  confirmed = false;
}

export class FindSimilarCommandData {
  constructor(
    public readonly post: ScrapedPostDetails,
    public readonly selectedSite: SzuruSiteConfig,
    public readonly timeouts?: RequestTimeouts,
  ) {}
}

export class GetOperationsCommandData {
  constructor(
    public readonly instanceIds: string[],
    public readonly postKeys: string[],
  ) {}
}

export class SetPostUploadInfoData {
  constructor(
    public instanceId: string,
    public postId: string,
    public info: PostUploadInfo,
  ) {}
}

export class SetExactPostId {
  constructor(
    public readonly instanceId: string,
    public readonly postId: string,
    public readonly exactPostId: number,
  ) {}
}

export class PostUpdateCommandData {
  constructor(
    public readonly postId: number,
    public readonly updateRequest: UpdatePostRequest,
    public readonly selectedSite: SzuruSiteConfig,
  ) {}
}

export class FetchCommandData {
  constructor(
    public readonly url: string,
    public readonly options: RequestInit | undefined = undefined,
  ) {}
}

export class SzuruSiteConfig {
  id = window.crypto.randomUUID();
  domain = "https://example.com";
  username = "user";
  authToken = "";
}

export class TagCategoryColor {
  constructor(
    public name: string,
    public color: string,
  ) {}
}

export const getDefaultTagCategories = () => [
  new TagCategoryColor("copyright", "#a0a"),
  new TagCategoryColor("character", "#0a0"),
  new TagCategoryColor("artist", "#a00"),
  new TagCategoryColor("meta", "#f80"),
];
