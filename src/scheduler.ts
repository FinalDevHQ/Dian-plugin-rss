/**
 * 调度器
 * 使用 setInterval 管理 RSS 订阅源的定时抓取
 */

import type { PluginStore } from "@myfinal/plugin-runtime";
import type { RssFeed, RssSettings } from "./types.js";
import { listFeeds, updateFeed, isArticleExists, saveArticle, cleanupOldHistory } from "./db.js";
import { parseFeed } from "./parser.js";
import { renderArticleCard, isPuppeteerAvailable } from "./renderer.js";
import { pluginState } from "./state.js";

interface ScheduledTask {
  interval: ReturnType<typeof setInterval>;
  feedId: number;
}

const tasks = new Map<number, ScheduledTask>();

/**
 * 将 cron 表达式转换为毫秒间隔
 * 仅支持常用格式
 */
function cronToMs(cron: string): number {
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return 30 * 60 * 1000;

  const [minute, hour] = parts;

  if (minute.startsWith("*/")) {
    const interval = parseInt(minute.slice(2));
    return interval * 60 * 1000;
  }

  if (hour.startsWith("*/")) {
    const interval = parseInt(hour.slice(2));
    return interval * 3600 * 1000;
  }

  if (minute === "0" && hour === "0") return 24 * 3600 * 1000;

  return 30 * 60 * 1000;
}

/**
 * 解析 cron 表达式为可读文本
 */
export function cronToLabel(cron: string): string {
  const ms = cronToMs(cron);
  const minutes = ms / 60000;
  if (minutes < 60) return `每 ${minutes} 分钟`;
  const hours = minutes / 60;
  if (hours < 24) return `每 ${hours} 小时`;
  return `每天`;
}

// ── 任务管理 ───────────────────────────────────────────────────────────────

export async function startAllTasks(
  store: PluginStore,
  settings: RssSettings,
): Promise<void> {
  pluginState.settings = settings;
  const feeds = await listFeeds(store);
  for (const feed of feeds) {
    if (feed.status === 1) {
      startTask(store, feed, settings);
    }
  }
}

export function stopAllTasks(): void {
  for (const [id, task] of tasks) {
    clearInterval(task.interval);
    tasks.delete(id);
  }
}

export function startTask(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
): void {
  stopTask(feed.id);

  const interval = setInterval(async () => {
    await fetchAndPush(store, feed, settings);
  }, cronToMs(feed.cron));

  tasks.set(feed.id, { interval, feedId: feed.id });
  console.log(`[rss] 已启动定时任务: ${feed.title} (${cronToLabel(feed.cron)})`);
}

export function stopTask(feedId: number): void {
  const task = tasks.get(feedId);
  if (task) {
    clearInterval(task.interval);
    tasks.delete(feedId);
  }
}

export function restartTask(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
): void {
  stopTask(feed.id);
  if (feed.status === 1) {
    startTask(store, feed, settings);
  }
}

// ── 抓取与推送 ─────────────────────────────────────────────────────────────

export async function fetchAndPush(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
): Promise<{ ok: boolean; newArticles: number; error?: string }> {
  try {
    console.log(`[rss] 开始抓取: ${feed.title} (${feed.url})`);

    const articles = await parseFeed(feed.url, settings.proxy || undefined);

    const newArticles: typeof articles = [];
    for (const article of articles) {
      if (!(await isArticleExists(store, feed.id, article))) {
        newArticles.push(article);
      }
    }

    if (newArticles.length === 0) {
      console.log(`[rss] ${feed.title}: 没有新文章`);
      await updateFeed(store, feed.id, {
        lastFetchedAt: new Date().toISOString(),
        errorCount: 0,
      });
      return { ok: true, newArticles: 0 };
    }

    console.log(`[rss] ${feed.title}: 发现 ${newArticles.length} 篇新文章`);

    const puppeteerAvailable = await isPuppeteerAvailable(settings.puppeteerUrl);

    for (const article of newArticles) {
      await saveArticle(store, feed.id, article);

      for (const target of feed.targets) {
        await pushArticle(article, target, settings, puppeteerAvailable);
      }
    }

    await updateFeed(store, feed.id, {
      lastFetchedAt: new Date().toISOString(),
      errorCount: 0,
    });

    await cleanupOldHistory(store, feed.id);

    return { ok: true, newArticles: newArticles.length };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`[rss] ${feed.title} 抓取失败: ${errorMsg}`);

    const newErrorCount = feed.errorCount + 1;
    await updateFeed(store, feed.id, {
      errorCount: newErrorCount,
      status: newErrorCount >= 5 ? 2 : feed.status,
    });

    if (newErrorCount >= 5 && settings.adminTarget) {
      await pluginState.sendToTarget(
        settings.adminTarget,
        `[RSS 异常] ${feed.title} 连续失败 ${newErrorCount} 次，已标记为异常。\n错误: ${errorMsg}`
      );
    }

    return { ok: false, newArticles: 0, error: errorMsg };
  }
}

// ── 消息推送 ───────────────────────────────────────────────────────────────

async function pushArticle(
  article: { title: string; link: string; summary: string; author: string | null; publishedAt: string | null; imageUrl: string | null },
  target: { type: string; id: string },
  settings: RssSettings,
  puppeteerAvailable: boolean
): Promise<void> {
  if (puppeteerAvailable) {
    try {
      const imageBase64 = await renderArticleCard(article, settings.puppeteerUrl);
      if (imageBase64) {
        await pluginState.sendToTarget(target, [
          { type: "image", data: { file: `base64://${imageBase64}` } },
        ]);
        return;
      }
    } catch {
      // 图片生成失败，降级为文本
    }
  }

  const text = formatTextMessage(article);
  await pluginState.sendToTarget(target, text);
}

function formatTextMessage(article: { title: string; link: string; summary: string; author: string | null; publishedAt: string | null }): string {
  const lines: string[] = [];
  lines.push(`📰 ${article.title}`);
  if (article.summary) {
    lines.push(article.summary);
  }
  const meta: string[] = [];
  if (article.author) meta.push(`作者: ${article.author}`);
  if (article.publishedAt) {
    const date = new Date(article.publishedAt);
    meta.push(`时间: ${date.toLocaleDateString("zh-CN")}`);
  }
  if (meta.length > 0) {
    lines.push(meta.join(" | "));
  }
  lines.push(`🔗 ${article.link}`);
  return lines.join("\n");
}
