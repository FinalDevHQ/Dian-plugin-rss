/**
 * HTML 模板渲染
 * 调用 Puppeteer 插件将 HTML 转换为图片
 */

// ── Puppeteer 通信 ─────────────────────────────────────────────────────────

export async function isPuppeteerAvailable(puppeteerUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${puppeteerUrl}/plugins/puppeteer/api/status`, {
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const data = await response.json() as { code?: number; data?: { browser?: { connected?: boolean } } };
      return data.code === 0 && data.data?.browser?.connected === true;
    }
  } catch {
    // Puppeteer 插件不可用
  }
  return false;
}

async function renderHtmlToImage(html: string, puppeteerUrl: string): Promise<string | null> {
  try {
    const response = await fetch(`${puppeteerUrl}/plugins/puppeteer/api/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html }),
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) {
      const data = await response.json() as { code: number; data?: string };
      if (data.code === 0 && data.data) return data.data;
    }
  } catch {
    // 渲染失败
  }
  return null;
}

// ── 文章卡片渲染 ───────────────────────────────────────────────────────────

interface ArticleData {
  title: string;
  link: string;
  summary: string;
  author: string | null;
  publishedAt: string | null;
  imageUrl: string | null;
}

export async function renderArticleCard(
  article: ArticleData,
  puppeteerUrl: string
): Promise<string | null> {
  const html = generateArticleCardHtml(article);
  return renderHtmlToImage(html, puppeteerUrl);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function generateArticleCardHtml(article: ArticleData): string {
  const title = escapeHtml(article.title);
  const summary = escapeHtml(article.summary);
  const author = article.author ? escapeHtml(article.author) : "";
  const publishedAt = article.publishedAt
    ? new Date(article.publishedAt).toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const link = escapeHtml(article.link);

  const imageHtml = article.imageUrl
    ? `<div class="article-image"><img src="${escapeHtml(article.imageUrl)}" alt="" /></div>`
    : "";

  const metaParts: string[] = [];
  if (author) metaParts.push(`<span class="meta-item">✍️ ${author}</span>`);
  if (publishedAt) metaParts.push(`<span class="meta-item">📅 ${publishedAt}</span>`);
  const metaHtml = metaParts.length > 0
    ? `<div class="article-meta">${metaParts.join("")}</div>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 24px;
      display: flex;
      justify-content: center;
      min-height: 100vh;
    }
    .card {
      width: 420px;
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(20px);
      border-radius: 20px;
      overflow: hidden;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    }
    .card-header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 20px 24px;
      color: white;
    }
    .card-header .source {
      font-size: 12px;
      opacity: 0.8;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 4px;
    }
    .article-image {
      width: 100%;
      height: 200px;
      overflow: hidden;
    }
    .article-image img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .card-body {
      padding: 24px;
    }
    .article-title {
      font-size: 20px;
      font-weight: 700;
      color: #1a1a2e;
      line-height: 1.4;
      margin-bottom: 12px;
    }
    .article-summary {
      font-size: 14px;
      color: #666;
      line-height: 1.6;
      margin-bottom: 16px;
    }
    .article-meta {
      display: flex;
      gap: 16px;
      margin-bottom: 16px;
    }
    .meta-item {
      font-size: 12px;
      color: #888;
    }
    .card-footer {
      padding: 16px 24px;
      background: #f8f9fa;
      border-top: 1px solid #eee;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .read-more {
      font-size: 13px;
      color: #667eea;
      text-decoration: none;
      font-weight: 600;
    }
    .qrcode {
      width: 60px;
      height: 60px;
      background: #eee;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: #999;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="card-header">
      <div class="source">RSS 订阅</div>
    </div>
    ${imageHtml}
    <div class="card-body">
      <h1 class="article-title">${title}</h1>
      ${summary ? `<p class="article-summary">${summary}</p>` : ""}
      ${metaHtml}
    </div>
    <div class="card-footer">
      <a href="${link}" class="read-more">阅读全文 →</a>
      <div class="qrcode">QR Code</div>
    </div>
  </div>
</body>
</html>`;
}

// ── 预览用 HTML ───────────────────────────────────────────────────────────

export function generatePreviewHtml(): string {
  return generateArticleCardHtml({
    title: "示例文章标题：这是一篇测试文章",
    link: "https://example.com/article/1",
    summary: "这是一段示例摘要，用于预览文章卡片的效果。RSS 插件会自动抓取订阅源的最新文章，并生成精美的卡片推送到您的聊天渠道。",
    author: "示例作者",
    publishedAt: new Date().toISOString(),
    imageUrl: null,
  });
}
