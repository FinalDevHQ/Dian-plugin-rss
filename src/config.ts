import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type RssSettings, DEFAULT_SETTINGS } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = resolve(__dirname, "config.json");

export interface Config {
  settings: RssSettings;
}

export const DEFAULTS: Config = {
  settings: { ...DEFAULT_SETTINGS },
};

export function loadConfig(): Config {
  try {
    if (existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Partial<Config>;
      return {
        settings: { ...DEFAULT_SETTINGS, ...raw.settings },
      };
    }
  } catch { /* 读取失败时使用默认值 */ }
  return { ...DEFAULTS };
}

export function saveConfig(cfg: Config): void {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}
