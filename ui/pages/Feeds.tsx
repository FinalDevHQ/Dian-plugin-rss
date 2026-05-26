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

function TargetEditor({ targets, onChange }: { targets: PushTarget[]; onChange: (t: PushTarget[]) => void }) {
  const [newType, setNewType] = useState<"group" | "private">("group");
  const [newId, setNewId] = useState("");
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [friends, setFriends] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch(`${API}/groups`).then(r => r.json()).catch(() => ({ ok: false, groups: [] })),
      apiFetch(`${API}/friends`).then(r => r.json()).catch(() => ({ ok: false, friends: [] })),
    ]).then(([g, f]) => {
      if (g.ok) setGroups(g.groups);
      if (f.ok) setFriends(f.friends);
      setLoading(false);
    });
  }, []);

  const list = newType === "group" ? groups : friends;

  const addTarget = () => {
    if (!newId.trim()) return;
    if (targets.some(t => t.type === newType && t.id === newId.trim())) return;
    onChange([...targets, { type: newType, id: newId.trim() }]);
    setNewId("");
  };

  const removeTarget = (index: number) => {
    onChange(targets.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-2">
      {targets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {targets.map((t, i) => {
            const name = t.type === "group"
              ? groups.find(g => g.id === t.id)?.name
              : friends.find(f => f.id === t.id)?.name;
            return (
              <span key={i} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {t.type === "group" ? "群" : "私"} {name || t.id}
                <button onClick={() => removeTarget(i)} className="ml-1 text-blue-400 hover:text-blue-600">×</button>
              </span>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        <select
          className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          value={newType}
          onChange={(e) => { setNewType(e.target.value as "group" | "private"); setNewId(""); }}
        >
          <option value="group">群聊</option>
          <option value="private">私聊</option>
        </select>
        {loading ? (
          <div className="flex-1 text-sm text-slate-400 py-1.5">加载中...</div>
        ) : list.length > 0 ? (
          <select
            className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
          >
            <option value="">{newType === "group" ? "选择群聊" : "选择好友"}</option>
            {list.map(item => (
              <option key={item.id} value={item.id}>{item.name} ({item.id})</option>
            ))}
          </select>
        ) : (
          <Input
            placeholder={newType === "group" ? "手动输入群号（需先发消息激活）" : "手动输入QQ号（需先发消息激活）"}
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            className="flex-1"
            onKeyDown={(e) => e.key === "Enter" && addTarget()}
          />
        )}
        <Button variant="secondary" size="sm" onClick={addTarget}>添加</Button>
      </div>
    </div>
  );
}

export default function FeedsPage() {
  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCron, setNewCron] = useState("*/30 * * * *");
  const [newTargets, setNewTargets] = useState<PushTarget[]>([]);
  const [adding, setAdding] = useState(false);

  const [editId, setEditId] = useState<number | null>(null);
  const [editTargets, setEditTargets] = useState<PushTarget[]>([]);
  const [editCron, setEditCron] = useState("");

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
    if (newTargets.length === 0) {
      alert("请至少添加一个推送目标");
      return;
    }
    setAdding(true);
    try {
      const r = await apiFetch(`${API}/feeds`, {
        method: "POST",
        body: JSON.stringify({
          url: newUrl,
          title: newTitle || undefined,
          cron: newCron,
          targets: newTargets,
        }),
      }).then((r) => r.json());
      if (r.ok) {
        setShowAdd(false);
        setNewUrl("");
        setNewTitle("");
        setNewCron("*/30 * * * *");
        setNewTargets([]);
        loadFeeds();
      }
    } catch { /* ignore */ }
    setAdding(false);
  };

  const startEdit = (feed: RssFeed) => {
    setEditId(feed.id);
    setEditTargets([...feed.targets]);
    setEditCron(feed.cron);
  };

  const saveEdit = async () => {
    if (editId === null) return;
    if (editTargets.length === 0) {
      alert("请至少保留一个推送目标");
      return;
    }
    try {
      await apiFetch(`${API}/feeds/${editId}`, {
        method: "PUT",
        body: JSON.stringify({ targets: editTargets, cron: editCron }),
      });
      setEditId(null);
      loadFeeds();
    } catch { /* ignore */ }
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
          <p className="text-sm text-slate-400">每个订阅源独立配置推送目标，支持多群/私聊</p>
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
                <label className="text-xs font-medium text-slate-500">抓取频率</label>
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
                    <option value="*/1 * * * *">每 1 分钟</option>
                    <option value="*/5 * * * *">每 5 分钟</option>
                    <option value="*/10 * * * *">每 10 分钟</option>
                    <option value="*/15 * * * *">每 15 分钟</option>
                    <option value="*/30 * * * *">每 30 分钟</option>
                    <option value="0 * * * *">每小时</option>
                    <option value="0 */6 * * *">每 6 小时</option>
                    <option value="0 0 * * *">每天</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500">推送目标 *</label>
                <p className="text-xs text-slate-400 mb-2">新文章将推送到以下群/私聊（至少添加一个）</p>
                <TargetEditor targets={newTargets} onChange={setNewTargets} />
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => { setShowAdd(false); setNewTargets([]); }}>取消</Button>
                <Button onClick={addFeed} disabled={adding || !newUrl.trim() || newTargets.length === 0}>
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

                    {/* 推送目标 */}
                    <div className="flex flex-wrap gap-1 mb-2">
                      {feed.targets.length === 0 ? (
                        <span className="text-xs text-red-400">未配置推送目标</span>
                      ) : feed.targets.map((t, i) => (
                        <span key={i} className="inline-flex items-center px-1.5 py-0.5 text-[10px] rounded bg-blue-50 text-blue-600 border border-blue-200">
                          {t.type === "group" ? "群" : "私"} {t.id}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-400">
                      <span>⏱ {feed.cron}</span>
                      <span>📅 上次: {formatTime(feed.lastFetchedAt)}</span>
                    </div>

                    {/* 编辑模式 */}
                    {editId === feed.id && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
                        <div>
                          <label className="text-xs font-medium text-slate-500">抓取频率</label>
                          <div className="flex gap-2 mt-1">
                            <Input
                              value={editCron}
                              onChange={(e) => setEditCron(e.target.value)}
                              className="flex-1"
                            />
                            <select
                              className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                              value={editCron}
                              onChange={(e) => setEditCron(e.target.value)}
                            >
                              <option value="*/1 * * * *">每 1 分钟</option>
                              <option value="*/5 * * * *">每 5 分钟</option>
                              <option value="*/10 * * * *">每 10 分钟</option>
                              <option value="*/15 * * * *">每 15 分钟</option>
                              <option value="*/30 * * * *">每 30 分钟</option>
                              <option value="0 * * * *">每小时</option>
                              <option value="0 */6 * * *">每 6 小时</option>
                              <option value="0 0 * * *">每天</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="text-xs font-medium text-slate-500">推送目标</label>
                          <TargetEditor targets={editTargets} onChange={setEditTargets} />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <Button variant="secondary" size="sm" onClick={() => setEditId(null)}>取消</Button>
                          <Button size="sm" onClick={saveEdit}>保存</Button>
                        </div>
                      </div>
                    )}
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
                      onClick={() => startEdit(feed)}
                    >
                      编辑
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
