/**
 * RSS 插件类型定义
 */

// ── 订阅源状态 ─────────────────────────────────────────────────────────────

export const FEED_STATUS = {
  DISABLED: 0,
  ENABLED: 1,
  ERROR: 2,
} as const;

export type FeedStatus = typeof FEED_STATUS[keyof typeof FEED_STATUS];

export const FEED_STATUS_NAMES: Record<FeedStatus, string> = {
  [FEED_STATUS.DISABLED]: "禁用",
  [FEED_STATUS.ENABLED]: "启用",
  [FEED_STATUS.ERROR]: "异常",
};

// ── 推送目标类型 ───────────────────────────────────────────────────────────

export const TARGET_TYPE = {
  GROUP: "group",
  PRIVATE: "private",
} as const;

export type TargetType = typeof TARGET_TYPE[keyof typeof TARGET_TYPE];

export interface PushTarget {
  type: TargetType;
  id: string;
}

// ── 订阅源 ─────────────────────────────────────────────────────────────────

export interface RssFeed {
  id: number;
  title: string;
  url: string;
  cron: string;
  targets: PushTarget[];
  status: FeedStatus;
  errorCount: number;
  lastFetchedAt: string | null;
  favicon: string | null;
  createdAt: string;
}

// ── 历史记录 ───────────────────────────────────────────────────────────────

export interface RssHistory {
  id: number;
  feedId: number;
  uniqueKey: string;
  title: string;
  link: string;
  summary: string | null;
  author: string | null;
  publishedAt: string | null;
  createdAt: string;
}

// ── RSS 文章（解析后的格式） ───────────────────────────────────────────────

export interface RssArticle {
  title: string;
  link: string;
  guid: string;
  summary: string;
  author: string | null;
  publishedAt: string | null;
  imageUrl: string | null;
}

// ── 全局设置 ───────────────────────────────────────────────────────────────

export interface RssSettings {
  proxy: string | null;
  maxConcurrent: number;
  maxRetries: number;
  retryDelay: number;
  adminTarget: PushTarget | null;
  puppeteerUrl: string;
}

export const DEFAULT_SETTINGS: RssSettings = {
  proxy: null,
  maxConcurrent: 3,
  maxRetries: 3,
  retryDelay: 5000,
  adminTarget: null,
  puppeteerUrl: "http://127.0.0.1:3000",
};

// ── 数据库行类型 ───────────────────────────────────────────────────────────

export interface FeedRow {
  id: number;
  title: string;
  url: string;
  cron: string;
  targets: string; // JSON string
  status: number;
  error_count: number;
  last_fetched_at: string | null;
  favicon: string | null;
  created_at: string;
}

export interface HistoryRow {
  id: number;
  feed_id: number;
  unique_key: string;
  title: string;
  link: string;
  summary: string | null;
  author: string | null;
  published_at: string | null;
  created_at: string;
}

// ── API 响应类型 ───────────────────────────────────────────────────────────

export interface FeedListResponse {
  ok: boolean;
  feeds: RssFeed[];
}

export interface FeedResponse {
  ok: boolean;
  feed?: RssFeed;
  error?: string;
}

export interface HistoryListResponse {
  ok: boolean;
  history: RssHistory[];
  total: number;
}

export interface SettingsResponse {
  ok: boolean;
  settings: RssSettings;
}

export interface FetchResult {
  ok: boolean;
  newArticles: number;
  error?: string;
}
