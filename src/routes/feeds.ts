/**
 * 订阅源 CRUD API 路由
 */

import type { PluginStore } from "@myfinal/plugin-runtime";
import type { RssSettings, PushTarget } from "../types.js";
import { listFeeds, getFeed, createFeed, updateFeed, deleteFeed } from "../db.js";
import { parseFeed, validateFeedUrl } from "../parser.js";
import { startTask, stopTask, restartTask, fetchAndPush } from "../scheduler.js";

type Request = { body?: unknown; params?: Record<string, string>; pluginStore?: PluginStore };
type Reply = { send: (data: unknown) => void; status: (code: number) => { send: (data: unknown) => void } };

export function registerFeedRoutes(
  ctx: { route: (method: string, path: string, handler: (req: Request, reply: Reply) => void) => void },
  settings: RssSettings,
  sendAction: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>
): void {
  // GET /feeds - 获取订阅源列表
  ctx.route("GET", "/feeds", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const feeds = await listFeeds(store);
    reply.send({ ok: true, feeds });
  });

  // GET /feeds/:id - 获取单个订阅源
  ctx.route("GET", "/feeds/:id", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const id = parseInt(req.params?.id || "0");
    if (!id) {
      reply.status(400).send({ ok: false, error: "无效的 ID" });
      return;
    }

    const feed = await getFeed(store, id);
    if (!feed) {
      reply.status(404).send({ ok: false, error: "订阅源不存在" });
      return;
    }

    reply.send({ ok: true, feed });
  });

  // POST /feeds - 添加订阅源
  ctx.route("POST", "/feeds", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const body = req.body as {
      title?: string;
      url?: string;
      cron?: string;
      targets?: PushTarget[];
    };

    if (!body.url) {
      reply.status(400).send({ ok: false, error: "请提供 RSS URL" });
      return;
    }

    // 验证 RSS URL
    const validation = await validateFeedUrl(body.url);
    if (!validation.valid) {
      reply.status(400).send({ ok: false, error: `无效的 RSS: ${validation.error}` });
      return;
    }

    const feed = await createFeed(store, {
      title: body.title || validation.title || "未命名订阅",
      url: body.url,
      cron: body.cron || "*/30 * * * *",
      targets: body.targets || [],
    });

    // 启动定时任务
    startTask(store, feed, settings, sendAction);

    reply.send({ ok: true, feed });
  });

  // PUT /feeds/:id - 更新订阅源
  ctx.route("PUT", "/feeds/:id", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const id = parseInt(req.params?.id || "0");
    if (!id) {
      reply.status(400).send({ ok: false, error: "无效的 ID" });
      return;
    }

    const feed = await getFeed(store, id);
    if (!feed) {
      reply.status(404).send({ ok: false, error: "订阅源不存在" });
      return;
    }

    const body = req.body as Partial<{
      title: string;
      url: string;
      cron: string;
      targets: PushTarget[];
      status: number;
    }>;

    await updateFeed(store, id, {
      title: body.title,
      url: body.url,
      cron: body.cron,
      targets: body.targets,
      status: body.status as 0 | 1 | 2 | undefined,
    });

    // 重启定时任务
    const updatedFeed = await getFeed(store, id);
    if (updatedFeed) {
      restartTask(store, updatedFeed, settings, sendAction);
    }

    reply.send({ ok: true, feed: updatedFeed });
  });

  // DELETE /feeds/:id - 删除订阅源
  ctx.route("DELETE", "/feeds/:id", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const id = parseInt(req.params?.id || "0");
    if (!id) {
      reply.status(400).send({ ok: false, error: "无效的 ID" });
      return;
    }

    // 停止定时任务
    stopTask(id);

    // 删除订阅源和历史记录
    await deleteFeed(store, id);

    reply.send({ ok: true });
  });

  // POST /feeds/:id/fetch - 手动触发抓取
  ctx.route("POST", "/feeds/:id/fetch", async (req, reply) => {
    const store = req.pluginStore;
    if (!store) {
      reply.send({ ok: false, error: "PluginStore 未启用" });
      return;
    }

    const id = parseInt(req.params?.id || "0");
    if (!id) {
      reply.status(400).send({ ok: false, error: "无效的 ID" });
      return;
    }

    const feed = await getFeed(store, id);
    if (!feed) {
      reply.status(404).send({ ok: false, error: "订阅源不存在" });
      return;
    }

    const result = await fetchAndPush(store, feed, settings, sendAction);
    reply.send(result);
  });

  // POST /feeds/validate - 验证 RSS URL
  ctx.route("POST", "/feeds/validate", async (req, reply) => {
    const body = req.body as { url?: string };
    if (!body.url) {
      reply.status(400).send({ ok: false, error: "请提供 RSS URL" });
      return;
    }

    const result = await validateFeedUrl(body.url);
    reply.send({ ok: result.valid, title: result.title, error: result.error });
  });
}
