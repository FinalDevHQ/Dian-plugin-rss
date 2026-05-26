import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardContent, Label, Button, Badge, Input } from "../components";
import { API, apiFetch } from "../api";

interface PushTarget {
  type: "group" | "private";
  id: string;
}

interface RssFeed {
  id: number;
  title: string;
  url: string;
  cron: string;
  targets: PushTarget[];
  status: number;
  errorCount: number;
  lastFetchedAt: string | null;
  favicon: string | null;
  createdAt: string;
}

const STATUS_NAMES: Record<number, string> = {
  0: "禁用",
  1: "启用",
  2: "异常",
};

const STATUS_COLORS: Record<number, string> = {
  0: "border-slate-200 bg-slate-50 text-slate-500",
  1: "border-emerald-200 bg-emerald-50 text-emerald-700",
  2: "border-red-200 bg-red-50 text-red-700",
};

export default function FeedsPage() {
  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCron, setNewCron] = useState("*/30 * * * *");
  const [adding, setAdding] = useState(false);

  const loadFeeds = useCallback(async () => {
    try {
      const r = await apiFetch(`${API}/feeds`).then((r) => r.json());
      if (r.ok) setFeeds(r.feeds);
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { loadFeeds(); }, [loadFeeds]);

  const addFeed = async () => {
    if (!newUrl.trim()) return;
    setAdding(true);
    try {
      const r = await apiFetch(`${API}/feeds`, {
        method: "POST",
        body: JSON.stringify({
          url: newUrl,
          title: newTitle || undefined,
          cron: newCron,
        }),
      }).then((r) => r.json());
      if (r.ok) {
        setShowAdd(false);
        setNewUrl("");
        setNewTitle("");
        setNewCron("*/30 * * * *");
        loadFeeds();
      }
    } catch { /* ignore */ }
    setAdding(false);
  };

  const toggleFeed = async (feed: RssFeed) => {
    try {
      await apiFetch(`${API}/feeds/${feed.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: feed.status === 1 ? 0 : 1 }),
      });
      loadFeeds();
    } catch { /* ignore */ }
  };

  const deleteFeed = async (id: number) => {
    if (!confirm("确定删除此订阅源？")) return;
    try {
      await apiFetch(`${API}/feeds/${id}`, { method: "DELETE" });
      loadFeeds();
    } catch { /* ignore */ }
  };

  const manualFetch = async (id: number) => {
    try {
      const r = await apiFetch(`${API}/feeds/${id}/fetch`, { method: "POST" }).then((r) => r.json());
      if (r.ok) {
        alert(`抓取完成，新增 ${r.newArticles} 篇文章`);
        loadFeeds();
      }
    } catch { /* ignore */ }
  };

  const formatTime = (iso: string | null) => {
    if (!iso) return "从未";
    return new Date(iso).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (loading) {
    return <p className="text-sm text-slate-400 text-center py-12">加载中...</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">订阅源管理</h1>
          <p className="text-sm text-slate-400">管理 RSS 订阅源，支持 RSS 2.0、Atom、JSON Feed</p>
        </div>
        <Button onClick={() => setShowAdd(true)}>+ 添加订阅</Button>
      </div>

      {/* 添加订阅弹窗 */}
      {showAdd && (
        <Card>
          <CardHeader>
            <Label>添加订阅源</Label>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500">RSS URL *</label>
                <Input
                  placeholder="https://example.com/rss"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500">自定义名称（可选）</label>
                <Input
                  placeholder="默认抓取 XML 中的 Title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500">抓取频率（Cron 表达式）</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="*/30 * * * *"
                    value={newCron}
                    onChange={(e) => setNewCron(e.target.value)}
                    className="flex-1"
                  />
                  <select
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    value={newCron}
                    onChange={(e) => setNewCron(e.target.value)}
                  >
                    <option value="*/15 * * * *">每 15 分钟</option>
                    <option value="*/30 * * * *">每 30 分钟</option>
                    <option value="0 * * * *">每小时</option>
                    <option value="0 */6 * * *">每 6 小时</option>
                    <option value="0 0 * * *">每天</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => setShowAdd(false)}>取消</Button>
                <Button onClick={addFeed} disabled={adding || !newUrl.trim()}>
                  {adding ? "添加中..." : "添加"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 订阅源列表 */}
      {feeds.length === 0 ? (
        <Card>
          <CardContent className="py-12">
            <div className="text-center">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-12 h-12 mx-auto text-slate-300 mb-4">
                <circle cx="12" cy="12" r="9"/>
                <path d="M8 12a4 4 0 018 0"/>
                <circle cx="12" cy="8" r="1.5"/>
              </svg>
              <p className="text-slate-400">暂无订阅源</p>
              <p className="text-sm text-slate-300 mt-1">点击上方「添加订阅」按钮添加 RSS 源</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {feeds.map((feed) => (
            <Card key={feed.id}>
              <CardContent className="py-4">
                <div className="flex items-start gap-4">
                  {/* 状态指示 */}
                  <div className={`w-2.5 h-2.5 rounded-full mt-2 ${
                    feed.status === 1 ? "bg-emerald-500" : feed.status === 2 ? "bg-red-500" : "bg-slate-300"
                  }`} />

                  {/* 订阅源信息 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium text-slate-900">{feed.title}</span>
                      <Badge className={STATUS_COLORS[feed.status]}>
                        {STATUS_NAMES[feed.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-400 font-mono truncate mb-2">{feed.url}</p>
                    <div className="flex items-center gap-4 text-xs text-slate-400">
                      <span>⏱ {feed.cron}</span>
                      <span>📅 上次: {formatTime(feed.lastFetchedAt)}</span>
                      {feed.targets.length > 0 && (
                        <span>📢 目标: {feed.targets.length} 个</span>
                      )}
                    </div>
                  </div>

                  {/* 操作按钮 */}
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleFeed(feed)}
                    >
                      {feed.status === 1 ? "暂停" : "启用"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => manualFetch(feed.id)}
                    >
                      抓取
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => deleteFeed(feed.id)}
                    >
                      删除
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
