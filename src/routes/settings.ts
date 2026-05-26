/**
 * 全局设置 API 路由
 */

import type { RssSettings } from "../types.js";
import { saveConfig } from "../config.js";

type Request = { body?: unknown };
type Reply = { send: (data: unknown) => void };

export function registerSettingsRoutes(
  ctx: { route: (method: string, path: string, handler: (req: Request, reply: Reply) => void) => void },
  settings: RssSettings,
  onUpdate: (newSettings: RssSettings) => void
): void {
  // GET /settings - 获取全局设置
  ctx.route("GET", "/settings", (_req, reply) => {
    reply.send({ ok: true, settings });
  });

  // PUT /settings - 更新全局设置
  ctx.route("PUT", "/settings", (req, reply) => {
    const body = req.body as Partial<RssSettings>;

    // 更新设置
    if (body.proxy !== undefined) settings.proxy = body.proxy;
    if (body.maxConcurrent !== undefined) settings.maxConcurrent = body.maxConcurrent;
    if (body.maxRetries !== undefined) settings.maxRetries = body.maxRetries;
    if (body.retryDelay !== undefined) settings.retryDelay = body.retryDelay;
    if (body.adminTarget !== undefined) settings.adminTarget = body.adminTarget;
    if (body.puppeteerUrl !== undefined) settings.puppeteerUrl = body.puppeteerUrl;

    // 保存到配置文件
    saveConfig({ settings });

    // 通知更新
    onUpdate(settings);

    reply.send({ ok: true, settings });
  });

  // GET /puppeteer/status - 检查 Puppeteer 状态
  ctx.route("GET", "/puppeteer/status", async (_req, reply) => {
    try {
      const response = await fetch(`${settings.puppeteerUrl}/plugins/puppeteer/api/status`, {
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const data = await response.json() as { code?: number; data?: { browser?: { connected?: boolean } } };
        reply.send({
          ok: true,
          available: data.code === 0 && data.data?.browser?.connected === true,
        });
        return;
      }
    } catch {
      // 不可用
    }
    reply.send({ ok: true, available: false });
  });
}
