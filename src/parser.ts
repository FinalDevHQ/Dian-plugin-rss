/**
 * RSS 解析器
 * 使用 fetch + 简单 XML 解析，支持 RSS 2.0 和 Atom
 * 无第三方依赖，避免 CommonJS/ESM 兼容问题
 */

import type { RssArticle } from "./types.js";

/**
 * 解析 RSS/Atom Feed
 */
export async function parseFeed(url: string, proxy?: string): Promise<RssArticle[]> {
  const fetchUrl = proxy ? `${proxy}/${url}` : url;

  const response = await fetch(fetchUrl, {
    headers: {
      "User-Agent": "Dian-RSS-Plugin/1.0",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  const xml = await response.text();

  if (xml.includes("<feed") && xml.includes("<entry")) {
    return parseAtom(xml);
  }

  return parseRss(xml);
}

/**
 * 验证 RSS URL 是否有效
 */
export async function validateFeedUrl(url: string): Promise<{
  valid: boolean;
  title?: string;
  error?: string;
}> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Dian-RSS-Plugin/1.0" },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return { valid: false, error: `HTTP ${response.status}` };
    }

    const xml = await response.text();
    const titleMatch = xml.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    const title = titleMatch ? stripHtml(titleMatch[1].trim()) : undefined;

    return { valid: true, title };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : "无法访问",
    };
  }
}

// ── RSS 2.0 解析 ──────────────────────────────────────────────────────────

function parseRss(xml: string): RssArticle[] {
  const articles: RssArticle[] = [];
  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    articles.push({
      title: extractTag(item, "title") || "无标题",
      link: extractTag(item, "link") || "",
      guid: extractTag(item, "guid") || extractTag(item, "link") || "",
      summary: stripHtml(extractTag(item, "description") || extractTag(item, "content:encoded") || ""),
      author: extractTag(item, "dc:creator") || extractTag(item, "author") || null,
      publishedAt: extractTag(item, "pubDate") || null,
      imageUrl: extractImage(item),
    });
  }

  return articles;
}

// ── Atom 解析 ──────────────────────────────────────────────────────────────

function parseAtom(xml: string): RssArticle[] {
  const articles: RssArticle[] = [];
  const entryRegex = /<entry[\s>]([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const entry = match[1];
    const linkMatch = entry.match(/<link[^>]+href=["']([^"']+)["']/);
    const authorMatch = entry.match(/<author[\s>][\s\S]*?<name[\s>][\s\S]*?<\/name>/);
    const authorName = authorMatch ? extractTag(authorMatch[0], "name") : null;

    articles.push({
      title: extractTag(entry, "title") || "无标题",
      link: linkMatch ? linkMatch[1] : "",
      guid: extractTag(entry, "id") || linkMatch?.[1] || "",
      summary: stripHtml(extractTag(entry, "summary") || extractTag(entry, "content") || ""),
      author: authorName || extractTag(entry, "name") || null,
      publishedAt: extractTag(entry, "published") || extractTag(entry, "updated") || null,
      imageUrl: extractImage(entry),
    });
  }

  return articles;
}

// ── 工具函数 ───────────────────────────────────────────────────────────────

function extractTag(xml: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(regex);
  if (!match) return null;
  return decodeEntities(match[1].trim());
}

function extractImage(xml: string): string | null {
  const enclosure = xml.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image/);
  if (enclosure) return enclosure[1];

  const mediaContent = xml.match(/<media:content[^>]+url=["']([^"']+)["']/);
  if (mediaContent) return mediaContent[1];

  const imgTag = xml.match(/<img[^>]+src=["']([^"']+)["']/);
  if (imgTag) return imgTag[1];

  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 500);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}
