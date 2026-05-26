/**
 * 全局设置 API 路由
 */

import type { RssSettings } from "../types.js";
import { saveConfig } from "../config.js";

type Request = { body?: unknown; botManager?: { getBots?: () => Array<{ sendAction: (request: { action: string; params?: Record<string, unknown> }) => Promise<{ status?: string; ok?: boolean; data?: unknown }> }> } };
type Reply = { send: (data: unknown) => void };

export function registerSettingsRoutes(
  ctx: { route: (method: string, path: string, handler: (req: Request, reply: Reply) => void) => void },
  settings: RssSettings,
  onUpdate: (newSettings: RssSettings) => void
): void {
  ctx.route("GET", "/settings", (_req, reply) => {
    reply.send({ ok: true, settings });
  });

  ctx.route("PUT", "/settings", (req, reply) => {
    const body = req.body as Partial<RssSettings>;
    if (body.proxy !== undefined) settings.proxy = body.proxy;
    if (body.maxConcurrent !== undefined) settings.maxConcurrent = body.maxConcurrent;
    if (body.maxRetries !== undefined) settings.maxRetries = body.maxRetries;
    if (body.retryDelay !== undefined) settings.retryDelay = body.retryDelay;
    if (body.adminTarget !== undefined) settings.adminTarget = body.adminTarget;
    if (body.puppeteerUrl !== undefined) settings.puppeteerUrl = body.puppeteerUrl;
    saveConfig({ settings });
    onUpdate(settings);
    reply.send({ ok: true, settings });
  });

  ctx.route("GET", "/puppeteer/status", async (_req, reply) => {
    try {
      const response = await fetch(`${settings.puppeteerUrl}/plugins/puppeteer/api/status`, {
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const data = await response.json() as { code?: number; data?: { browser?: { connected?: boolean } } };
        reply.send({ ok: true, available: data.code === 0 && data.data?.browser?.connected === true });
        return;
      }
    } catch { /* 不可用 */ }
    reply.send({ ok: true, available: false });
  });

  ctx.route("GET", "/groups", async (req, reply) => {
    const bots = req.botManager?.getBots?.() || [];
    if (!bots.length) {
      reply.send({ ok: true, groups: [], message: "当前没有在线 Bot" });
      return;
    }
    const groups = new Map<string, { id: string; name: string }>();
    const results = await Promise.allSettled(
      bots.map((bot) => bot.sendAction({ action: "get_group_list", params: {} })),
    );
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const actionResult = result.value;
      if (actionResult.status !== "ok" && actionResult.ok !== true) continue;
      const data = actionResult.data;
      if (!Array.isArray(data)) continue;
      for (const item of data as Array<Record<string, unknown>>) {
        const groupId = item.group_id ?? item.groupId;
        if (groupId === undefined || groupId === null) continue;
        const key = String(groupId);
        const groupName = String(item.group_name ?? item.groupName ?? groupId);
        groups.set(key, { id: key, name: groupName });
      }
    }
    reply.send({ ok: true, groups: [...groups.values()] });
  });

  ctx.route("GET", "/friends", async (req, reply) => {
    const bots = req.botManager?.getBots?.() || [];
    if (!bots.length) {
      reply.send({ ok: true, friends: [], message: "当前没有在线 Bot" });
      return;
    }
    const friends = new Map<string, { id: string; name: string }>();
    const results = await Promise.allSettled(
      bots.map((bot) => bot.sendAction({ action: "get_friend_list", params: {} })),
    );
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const actionResult = result.value;
      if (actionResult.status !== "ok" && actionResult.ok !== true) continue;
      const data = actionResult.data;
      if (!Array.isArray(data)) continue;
      for (const item of data as Array<Record<string, unknown>>) {
        const userId = item.user_id ?? item.userId;
        if (userId === undefined || userId === null) continue;
        const key = String(userId);
        const nickname = String(item.nickname ?? item.remark ?? userId);
        friends.set(key, { id: key, name: nickname });
      }
    }
    reply.send({ ok: true, friends: [...friends.values()] });
  });
}
