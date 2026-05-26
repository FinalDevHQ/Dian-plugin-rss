import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardContent, Label, Button, Input } from "../components";
import { API, apiFetch } from "../api";

interface PushTarget {
  type: "group" | "private";
  id: string;
}

interface RssSettings {
  proxy: string | null;
  maxConcurrent: number;
  maxRetries: number;
  retryDelay: number;
  adminTarget: PushTarget | null;
  puppeteerUrl: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<RssSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [puppeteerAvailable, setPuppeteerAvailable] = useState<boolean | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const r = await apiFetch(`${API}/settings`).then((r) => r.json());
      if (r.ok) setSettings(r.settings);
    } catch { /* ignore */ }
  }, []);

  const checkPuppeteer = useCallback(async () => {
    try {
      const r = await apiFetch(`${API}/puppeteer/status`).then((r) => r.json());
      setPuppeteerAvailable(r.available);
    } catch {
      setPuppeteerAvailable(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    checkPuppeteer();
  }, [loadSettings, checkPuppeteer]);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const r = await apiFetch(`${API}/settings`, {
        method: "PUT",
        body: JSON.stringify(settings),
      }).then((r) => r.json());
      if (r.ok) setSettings(r.settings);
    } catch { /* ignore */ }
    setSaving(false);
  };

  if (!settings) {
    return <p className="text-sm text-slate-400 text-center py-12">加载中...</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">全局设置</h1>
        <p className="text-sm text-slate-400">配置 RSS 插件的全局参数</p>
      </div>

      {/* Puppeteer 状态 */}
      <Card>
        <CardHeader>
          <Label>Puppeteer 渲染服务</Label>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <div className={`w-2.5 h-2.5 rounded-full ${
              puppeteerAvailable === true ? "bg-emerald-500" : puppeteerAvailable === false ? "bg-red-500" : "bg-slate-300"
            }`} />
            <span className="text-sm text-slate-600">
              {puppeteerAvailable === true ? "已连接" : puppeteerAvailable === false ? "未连接" : "检查中..."}
            </span>
            <Button variant="secondary" size="sm" onClick={checkPuppeteer}>
              刷新
            </Button>
          </div>
          <div className="mt-3">
            <label className="text-xs font-medium text-slate-500">Puppeteer URL</label>
            <Input
              value={settings.puppeteerUrl}
              onChange={(e) => setSettings({ ...settings, puppeteerUrl: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      {/* 网络设置 */}
      <Card>
        <CardHeader>
          <Label>网络设置</Label>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <div>
              <label className="text-xs font-medium text-slate-500">全局代理（HTTP/SOCKS5）</label>
              <Input
                placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:1080"
                value={settings.proxy || ""}
                onChange={(e) => setSettings({ ...settings, proxy: e.target.value || null })}
              />
              <p className="text-xs text-slate-400 mt-1">留空表示不使用代理</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 抓取设置 */}
      <Card>
        <CardHeader>
          <Label>抓取设置</Label>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-medium text-slate-500">最大并发数</label>
              <Input
                type="number"
                min={1}
                max={10}
                value={settings.maxConcurrent}
                onChange={(e) => setSettings({ ...settings, maxConcurrent: parseInt(e.target.value) || 3 })}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">最大重试次数</label>
              <Input
                type="number"
                min={0}
                max={10}
                value={settings.maxRetries}
                onChange={(e) => setSettings({ ...settings, maxRetries: parseInt(e.target.value) || 3 })}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">重试延迟（毫秒）</label>
              <Input
                type="number"
                min={1000}
                max={60000}
                value={settings.retryDelay}
                onChange={(e) => setSettings({ ...settings, retryDelay: parseInt(e.target.value) || 5000 })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 管理员通知 */}
      <Card>
        <CardHeader>
          <Label>异常通知</Label>
          <p className="text-xs text-slate-400">订阅源连续失败 5 次时通知管理员</p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-500">通知目标类型</label>
              <select
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                value={settings.adminTarget?.type || ""}
                onChange={(e) => {
                  const type = e.target.value as "group" | "private" | "";
                  setSettings({
                    ...settings,
                    adminTarget: type ? { type: type as "group" | "private", id: settings.adminTarget?.id || "" } : null,
                  });
                }}
              >
                <option value="">不通知</option>
                <option value="group">群聊</option>
                <option value="private">私聊</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">目标 ID</label>
              <Input
                placeholder="群号或用户 ID"
                value={settings.adminTarget?.id || ""}
                onChange={(e) => {
                  if (settings.adminTarget) {
                    setSettings({
                      ...settings,
                      adminTarget: { ...settings.adminTarget, id: e.target.value },
                    });
                  }
                }}
                disabled={!settings.adminTarget}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 保存按钮 */}
      <div className="flex justify-end">
        <Button onClick={saveSettings} disabled={saving}>
          {saving ? "保存中..." : "保存设置"}
        </Button>
      </div>
    </div>
  );
}
