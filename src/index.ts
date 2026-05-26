import "reflect-metadata";
import {
  Plugin,
  Interceptor,
  type EventContext,
  type PluginSetupContext,
  type PluginStore,
} from "@myfinal/plugin-runtime";

import { PKG_VERSION } from "./version.js";
import { loadConfig } from "./config.js";
import { ensureTables } from "./db.js";
import { startAllTasks, stopAllTasks } from "./scheduler.js";
import { registerFeedRoutes } from "./routes/feeds.js";
import { registerSettingsRoutes } from "./routes/settings.js";
import { generatePreviewHtml } from "./renderer.js";
import { pluginState } from "./state.js";

function extractMessageText(ctx: EventContext): string {
  const payload = ctx.event.payload as Record<string, unknown>;
  if (typeof payload.text === "string") return payload.text;
  if (typeof payload.message === "string") return payload.message;
  if (Array.isArray(payload.message)) {
    return (payload.message as Array<{ type?: string; data?: { text?: string } }>)
      .filter((seg) => seg.type === "text")
      .map((seg) => seg.data?.text || "")
      .join("");
  }
  return "";
}

@Plugin({
  name: "dian-plugin-rss",
  description: "RSS 订阅聚合插件 - 支持 RSS/Atom/JSON Feed，定时抓取，图片推送",
  version: PKG_VERSION,
  author: "Dian",
  icon: "📰",
})
export default class RssPlugin {
  private readonly startTime = Date.now();
  private config = loadConfig();

  @Interceptor(10)
  async registerSender(ctx: EventContext): Promise<void> {
    if (ctx.event.type === "message") {
      const payload = ctx.event.payload as Record<string, unknown>;
      if (payload.groupId) {
        const groupId = String(payload.groupId);
        pluginState.registerGroupSender(groupId, async (action, params) => {
          await ctx.sendAction(action, params);
          return { ok: true };
        });
      }
      if (payload.userId) {
        const userId = String(payload.userId);
        pluginState.registerGroupSender(userId, async (action, params) => {
          await ctx.sendAction(action, params);
          return { ok: true };
        });
      }
    }
  }

  onSetup(ctx: PluginSetupContext): void {
    // ── 注册指令 ─────────────────────────────────────────────────────────
    ctx.command({
      name: "rss",
      aliases: ["rss", "订阅"],
      description: "RSS 订阅聚合插件",
      category: "工具",
      order: 40,
      children: [
        {
          name: "帮助",
          aliases: ["help", "命令"],
          pattern: /rss\s*(?:帮助|help|命令)$/i,
          description: "查看 RSS 插件指令",
          order: 10,
          handler: async (c: EventContext) => {
            await c.reply(
              "📰 RSS 订阅聚合插件\n" +
              "━━━━━━━━━━━━━━━━━━\n" +
              "指令列表:\n" +
              "  rss 帮助      - 显示此帮助\n" +
              "  rss 列表      - 查看订阅源列表\n" +
              "  rss 状态      - 查看插件状态\n" +
              "\n" +
              "Web 管理界面提供完整的订阅源管理功能"
            );
          },
        },
        {
          name: "列表",
          aliases: ["list", "ls"],
          pattern: /rss\s*(?:列表|list|ls)$/i,
          description: "查看订阅源列表",
          order: 20,
          handler: async (c: EventContext) => {
            if (!c.store) {
              await c.reply("PluginStore 未启用");
              return;
            }
            await ensureTables(c.store);
            const { listFeeds } = await import("./db.js");
            const feeds = await listFeeds(c.store);
            if (feeds.length === 0) {
              await c.reply("暂无订阅源，请通过 Web 管理界面添加");
              return;
            }
            const lines = feeds.map((f, i) => {
              const status = f.status === 1 ? "🟢" : f.status === 2 ? "🔴" : "⚪";
              return `${i + 1}. ${status} ${f.title}\n   ${f.url}`;
            });
            await c.reply(`📰 订阅源列表:\n${lines.join("\n")}`);
          },
        },
        {
          name: "状态",
          aliases: ["status"],
          pattern: /rss\s*(?:状态|status)$/i,
          description: "查看插件状态",
          order: 30,
          handler: async (c: EventContext) => {
            if (!c.store) {
              await c.reply("PluginStore 未启用");
              return;
            }
            await ensureTables(c.store);
            const { listFeeds } = await import("./db.js");
            const feeds = await listFeeds(c.store);
            const enabled = feeds.filter(f => f.status === 1).length;
            const error = feeds.filter(f => f.status === 2).length;
            const uptime = Math.floor((Date.now() - this.startTime) / 1000);
            const hours = Math.floor(uptime / 3600);
            const minutes = Math.floor((uptime % 3600) / 60);
            await c.reply(
              "📰 RSS 订阅聚合插件\n" +
              "━━━━━━━━━━━━━━━━━━\n" +
              `运行时长: ${hours}时${minutes}分\n` +
              `订阅源总数: ${feeds.length}\n` +
              `启用中: ${enabled}\n` +
              `异常: ${error}`
            );
          },
        },
      ],
    });

    // ── HTTP API 路由 ────────────────────────────────────────────────────

    // 注册订阅源 CRUD 路由
    registerFeedRoutes(ctx as any, this.config.settings);

    // 注册全局设置路由
    registerSettingsRoutes(ctx as any, this.config.settings, (newSettings) => {
      this.config.settings = newSettings;
    });

    // 状态 API
    ctx.route("GET", "/status", (_req, reply) => {
      reply.send({
        ok: true,
        startTime: this.startTime,
        settings: this.config.settings,
      });
    });

    // 预览 HTML
    ctx.route("GET", "/preview", (_req, reply) => {
      const html = generatePreviewHtml();
      reply.send(html);
    });

    // ── Web UI ───────────────────────────────────────────────────────────
    ctx.ui({ staticDir: "./public", entry: "index.html" });
  }

  async onStart(store: PluginStore): Promise<void> {
    // 初始化数据库表
    await ensureTables(store);

    // 启动所有定时任务
    await startAllTasks(store, this.config.settings);

    console.log(`[rss] 插件已加载，版本 ${PKG_VERSION}`);
  }

  async onStop(): Promise<void> {
    // 停止所有定时任务
    stopAllTasks();
    console.log("[rss] 插件已卸载");
  }
}
