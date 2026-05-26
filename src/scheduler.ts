/**
 * Cron 调度器
 * 管理 RSS 订阅源的定时抓取任务
 */

import cron from "node-cron";
import type { PluginStore } from "@myfinal/plugin-runtime";
import type { RssFeed, RssSettings, PushTarget } from "./types.js";
import { listFeeds, updateFeed, isArticleExists, saveArticle, cleanupOldHistory } from "./db.js";
import { parseFeed } from "./parser.js";
import { renderArticleCard, isPuppeteerAvailable } from "./renderer.js";

interface ScheduledTask {
  task: cron.ScheduledTask;
  feedId: number;
}

const tasks = new Map<number, ScheduledTask>();

// ── 任务管理 ───────────────────────────────────────────────────────────────

/**
 * 启动所有订阅源的定时任务
 */
export async function startAllTasks(
  store: PluginStore,
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>
): Promise<void> {
  const feeds = await listFeeds(store);
  for (const feed of feeds) {
    if (feed.status === 1) {
      startTask(store, feed, settings, sendAction);
    }
  }
}

/**
 * 停止所有定时任务
 */
export function stopAllTasks(): void {
  for (const [id, task] of tasks) {
    task.task.stop();
    tasks.delete(id);
  }
}

/**
 * 启动单个订阅源的定时任务
 */
export function startTask(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>
): void {
  // 停止已有任务
  stopTask(feed.id);

  // 验证 cron 表达式
  if (!cron.validate(feed.cron)) {
    console.error(`[rss] 无效的 cron 表达式: ${feed.cron} (feed: ${feed.title})`);
    return;
  }

  // 创建定时任务
  const task = cron.schedule(feed.cron, async () => {
    await fetchAndPush(store, feed, settings, sendAction);
  });

  tasks.set(feed.id, { task, feedId: feed.id });
  console.log(`[rss] 已启动定时任务: ${feed.title} (${feed.cron})`);
}

/**
 * 停止单个订阅源的定时任务
 */
export function stopTask(feedId: number): void {
  const task = tasks.get(feedId);
  if (task) {
    task.task.stop();
    tasks.delete(feedId);
  }
}

/**
 * 重启单个订阅源的定时任务
 */
export function restartTask(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>
): void {
  stopTask(feed.id);
  if (feed.status === 1) {
    startTask(store, feed, settings, sendAction);
  }
}

// ── 抓取与推送 ─────────────────────────────────────────────────────────────

/**
 * 手动触发抓取
 */
export async function fetchAndPush(
  store: PluginStore,
  feed: RssFeed,
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>
): Promise<{ ok: boolean; newArticles: number; error?: string }> {
  try {
    console.log(`[rss] 开始抓取: ${feed.title} (${feed.url})`);

    // 解析 RSS
    const articles = await parseFeed(feed.url, settings.proxy || undefined);

    // 过滤新文章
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

    // 检查 Puppeteer 是否可用
    const puppeteerAvailable = await isPuppeteerAvailable(settings.puppeteerUrl);

    // 推送新文章
    for (const article of newArticles) {
      // 保存到历史记录
      await saveArticle(store, feed.id, article);

      // 推送到目标
      for (const target of feed.targets) {
        await pushArticle(article, target, settings, sendAction, puppeteerAvailable);
      }
    }

    // 更新抓取时间和重置错误计数
    await updateFeed(store, feed.id, {
      lastFetchedAt: new Date().toISOString(),
      errorCount: 0,
    });

    // 清理旧历史记录
    await cleanupOldHistory(store, feed.id);

    return { ok: true, newArticles: newArticles.length };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`[rss] ${feed.title} 抓取失败: ${errorMsg}`);

    // 更新错误计数
    const newErrorCount = feed.errorCount + 1;
    await updateFeed(store, feed.id, {
      errorCount: newErrorCount,
      status: newErrorCount >= 5 ? 2 : feed.status,
    });

    // 连续失败 5 次通知管理员
    if (newErrorCount >= 5 && settings.adminTarget) {
      await sendAction(
        settings.adminTarget.type === "group" ? "send_group_msg" : "send_private_msg",
        {
          [settings.adminTarget.type === "group" ? "group_id" : "user_id"]: settings.adminTarget.id,
          message: `[RSS 异常] ${feed.title} 连续失败 ${newErrorCount} 次，已标记为异常。\n错误: ${errorMsg}`,
        }
      );
    }

    return { ok: false, newArticles: 0, error: errorMsg };
  }
}

// ── 消息推送 ───────────────────────────────────────────────────────────────

async function pushArticle(
  article: { title: string; link: string; summary: string; author: string | null; publishedAt: string | null; imageUrl: string | null },
  target: PushTarget,
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>,
  puppeteerAvailable: boolean
): Promise<void> {
  const targetType = target.type === "group" ? "group_id" : "user_id";

  // 尝试生成图片
  if (puppeteerAvailable) {
    try {
      const imageBase64 = await renderArticleCard(article, settings.puppeteerUrl);
      if (imageBase64) {
        await sendAction(
          target.type === "group" ? "send_group_msg" : "send_private_msg",
          {
            [targetType]: target.id,
            message: `[CQ:image,base64=${imageBase64}]`,
          }
        );
        return;
      }
    } catch {
      // 图片生成失败，降级为文本
    }
  }

  // 降级为文本摘要
  const text = formatTextMessage(article);
  await sendAction(
    target.type === "group" ? "send_group_msg" : "send_private_msg",
    {
      [targetType]: target.id,
      message: text,
    }
  );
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
