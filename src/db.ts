/**
 * RSS 插件数据库操作
 */

import type { PluginStore } from "@myfinal/plugin-runtime";
import type {
  RssFeed,
  RssHistory,
  RssArticle,
  FeedRow,
  HistoryRow,
  FeedStatus,
  PushTarget,
} from "./types.js";
import { createHash } from "node:crypto";

const PLUGIN_NAME = "dian-plugin-rss";
const FEEDS_TABLE = "rss_feeds";
const HISTORY_TABLE = "rss_history";

let tablesReady = false;

// ── 表初始化 ───────────────────────────────────────────────────────────────

export async function ensureTables(store: PluginStore): Promise<void> {
  if (tablesReady) return;

  await (store.createTable as any)(FEEDS_TABLE, [
    "title TEXT NOT NULL",
    "url TEXT NOT NULL",
    "cron TEXT NOT NULL",
    "targets TEXT NOT NULL",
    "status INTEGER NOT NULL DEFAULT 1",
    "error_count INTEGER NOT NULL DEFAULT 0",
    "last_fetched_at TEXT",
    "favicon TEXT",
    "created_at TEXT NOT NULL",
  ], PLUGIN_NAME);

  await (store.createTable as any)(HISTORY_TABLE, [
    "feed_id INTEGER NOT NULL",
    "unique_key TEXT NOT NULL",
    "title TEXT NOT NULL",
    "link TEXT NOT NULL",
    "summary TEXT",
    "author TEXT",
    "published_at TEXT",
    "created_at TEXT NOT NULL",
  ], PLUGIN_NAME);

  tablesReady = true;
}

// ── 订阅源 CRUD ────────────────────────────────────────────────────────────

function parseFeedRow(row: FeedRow): RssFeed {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    cron: row.cron,
    targets: JSON.parse(row.targets) as PushTarget[],
    status: row.status as FeedStatus,
    errorCount: row.error_count,
    lastFetchedAt: row.last_fetched_at,
    favicon: row.favicon,
    createdAt: row.created_at,
  };
}

export async function listFeeds(store: PluginStore): Promise<RssFeed[]> {
  await ensureTables(store);
  const rows = await store.query(FEEDS_TABLE, {}, { orderBy: "id", order: "DESC" });
  return rows.map((r) => parseFeedRow(r as unknown as FeedRow));
}

export async function getFeed(store: PluginStore, id: number): Promise<RssFeed | null> {
  await ensureTables(store);
  const rows = await store.query(FEEDS_TABLE, { id });
  if (rows.length === 0) return null;
  return parseFeedRow(rows[0] as unknown as FeedRow);
}

export async function createFeed(
  store: PluginStore,
  data: {
    title: string;
    url: string;
    cron: string;
    targets: PushTarget[];
    favicon?: string;
  }
): Promise<RssFeed> {
  await ensureTables(store);
  const now = new Date().toISOString();
  await store.insert(FEEDS_TABLE, {
    title: data.title,
    url: data.url,
    cron: data.cron,
    targets: JSON.stringify(data.targets),
    status: 1,
    error_count: 0,
    last_fetched_at: null,
    favicon: data.favicon || null,
    created_at: now,
  });

  // 获取刚创建的记录
  const feeds = await listFeeds(store);
  return feeds[0];
}

export async function updateFeed(
  store: PluginStore,
  id: number,
  data: Partial<{
    title: string;
    url: string;
    cron: string;
    targets: PushTarget[];
    status: FeedStatus;
    errorCount: number;
    lastFetchedAt: string;
    favicon: string;
  }>
): Promise<void> {
  await ensureTables(store);

  // PluginStore 没有 update 方法，需要先删除再插入
  const feed = await getFeed(store, id);
  if (!feed) return;

  await store.delete(FEEDS_TABLE, { id });
  await store.insert(FEEDS_TABLE, {
    title: data.title ?? feed.title,
    url: data.url ?? feed.url,
    cron: data.cron ?? feed.cron,
    targets: JSON.stringify(data.targets ?? feed.targets),
    status: data.status ?? feed.status,
    error_count: data.errorCount ?? feed.errorCount,
    last_fetched_at: data.lastFetchedAt ?? feed.lastFetchedAt,
    favicon: data.favicon ?? feed.favicon,
    created_at: feed.createdAt,
  });
}

export async function deleteFeed(store: PluginStore, id: number): Promise<void> {
  await ensureTables(store);
  await store.delete(FEEDS_TABLE, { id });
  // 同时删除该订阅源的历史记录
  await store.delete(HISTORY_TABLE, { feed_id: id });
}

// ── 历史记录 ───────────────────────────────────────────────────────────────

function generateUniqueKey(article: RssArticle): string {
  const key = article.guid || article.link;
  return createHash("md5").update(key).digest("hex");
}

export async function isArticleExists(
  store: PluginStore,
  feedId: number,
  article: RssArticle
): Promise<boolean> {
  await ensureTables(store);
  const uniqueKey = generateUniqueKey(article);
  const rows = await store.query(HISTORY_TABLE, { feed_id: feedId, unique_key: uniqueKey });
  return rows.length > 0;
}

export async function saveArticle(
  store: PluginStore,
  feedId: number,
  article: RssArticle
): Promise<void> {
  await ensureTables(store);
  const uniqueKey = generateUniqueKey(article);
  await store.insert(HISTORY_TABLE, {
    feed_id: feedId,
    unique_key: uniqueKey,
    title: article.title,
    link: article.link,
    summary: article.summary,
    author: article.author,
    published_at: article.publishedAt,
    created_at: new Date().toISOString(),
  });
}

export async function getHistory(
  store: PluginStore,
  feedId?: number,
  limit = 50
): Promise<RssHistory[]> {
  await ensureTables(store);
  const params: Record<string, unknown> = feedId ? { feed_id: feedId } : {};
  const rows = await store.query(HISTORY_TABLE, params, {
    limit,
    orderBy: "id",
    order: "DESC",
  });

  return rows.map((r) => {
    const row = r as unknown as HistoryRow;
    return {
      id: row.id,
      feedId: row.feed_id,
      uniqueKey: row.unique_key,
      title: row.title,
      link: row.link,
      summary: row.summary,
      author: row.author,
      publishedAt: row.published_at,
      createdAt: row.created_at,
    };
  });
}

export async function cleanupOldHistory(
  store: PluginStore,
  feedId: number,
  keepCount = 1000
): Promise<void> {
  await ensureTables(store);
  const all = await store.query(HISTORY_TABLE, { feed_id: feedId }, {
    orderBy: "id",
    order: "DESC",
  });

  if (all.length > keepCount) {
    const toDelete = all.slice(keepCount);
    for (const row of toDelete) {
      await store.delete(HISTORY_TABLE, { id: row.id });
    }
  }
}
