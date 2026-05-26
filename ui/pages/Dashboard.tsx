import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardContent, Label, StatCard } from "../components";
import { API, apiFetch } from "../api";

interface Status {
  startTime: number;
  settings: {
    puppeteerUrl: string;
  };
}

function fmtUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

export default function Dashboard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [uptime, setUptime] = useState("—");

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(`${API}/status`).then((r) => r.json());
      setStatus(data);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!status?.startTime) return;
    const start = status.startTime;
    setUptime(fmtUptime(Date.now() - start));
    const t = setInterval(() => setUptime(fmtUptime(Date.now() - start)), 1000);
    return () => clearInterval(t);
  }, [status?.startTime]);

  return (
    <div className="flex flex-col gap-6">
      {/* 页头 */}
      <div className="flex items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 text-white text-2xl shadow-md">
          📰
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">RSS 订阅聚合</h1>
          <p className="text-sm text-slate-400">定时抓取 RSS 源，生成精美卡片推送</p>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          label="运行时长"
          value={uptime}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
              <circle cx="12" cy="12" r="9" />
              <polyline points="12,7 12,12 15,15" />
            </svg>
          }
        />
        <StatCard
          label="Puppeteer"
          value={status?.settings.puppeteerUrl ? "已配置" : "未配置"}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
            </svg>
          }
        />
      </div>

      {/* 使用说明 */}
      <Card>
        <CardHeader>
          <Label>快速开始</Label>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-slate-600 space-y-2">
            <p>1. 在「订阅源」页面添加 RSS 地址</p>
            <p>2. 配置抓取频率和推送目标</p>
            <p>3. 插件会自动抓取并推送到指定渠道</p>
            <p className="text-slate-400 mt-4">
              支持 RSS 2.0、Atom、JSON Feed 格式
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
