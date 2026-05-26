import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { RssSettings } from "./types.js";
import { DEFAULT_SETTINGS } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

class PluginState {
  settings: RssSettings = { ...DEFAULT_SETTINGS };

  private groupSenders = new Map<string, (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>>();

  registerGroupSender(groupId: string, sender: (action: string, params: Record<string, unknown>) => Promise<{ ok: boolean }>): void {
    this.groupSenders.set(groupId, sender);
  }

  async sendGroupMsg(groupId: string, message: string | unknown[]): Promise<void> {
    const sender = this.groupSenders.get(groupId);
    if (sender) {
      if (Array.isArray(message)) {
        await sender("send_group_msg", { group_id: groupId, message });
      } else {
        await sender("send_group_msg", { group_id: groupId, message: [{ type: "text", data: { text: message } }] });
      }
    }
  }

  async sendPrivateMsg(userId: string, message: string | unknown[]): Promise<void> {
    const sender = this.groupSenders.get(userId);
    if (sender) {
      if (Array.isArray(message)) {
        await sender("send_private_msg", { user_id: userId, message });
      } else {
        await sender("send_private_msg", { user_id: userId, message: [{ type: "text", data: { text: message } }] });
      }
    }
  }

  async sendToTarget(target: { type: string; id: string }, message: string | unknown[]): Promise<void> {
    if (target.type === "group") {
      await this.sendGroupMsg(target.id, message);
    } else {
      await this.sendPrivateMsg(target.id, message);
    }
  }
}

export const pluginState = new PluginState();
