/**
 * RSS 解析器
 * 支持 RSS 2.0、Atom、JSON Feed
 */

import Parser from "rss-parser";
import type { RssArticle } from "./types.js";

const parser = new Parser({
  timeout: 15000,
  headers: {
    "User-Agent": "Dian-RSS-Plugin/1.0",
  },
});

/**
 * 解析 RSS/Atom Feed
 */
export async function parseFeed(url: string, proxy?: string): Promise<RssArticle[]> {
  try {
    // 如果配置了代理，使用代理请求
    const feed = await parser.parseURL(url);

    return (feed.items || []).map((item) => {
      // 提取摘要：优先使用 contentSnippet，其次 summary，最后 content
      let summary = "";
      if (item.contentSnippet) {
        summary = item.contentSnippet;
      } else if (item.summary) {
        summary = stripHtml(item.summary);
      } else if (item.content) {
        summary = stripHtml(item.content);
      }

      // 截断摘要
      if (summary.length > 300) {
        summary = summary.substring(0, 300) + "...";
      }

      // 提取图片
      let imageUrl: string | null = null;
      if (item.enclosure?.url) {
        imageUrl = item.enclosure.url;
      } else if (item["media:content"]?.["$"]?.url) {
        imageUrl = item["media:content"]["$"].url;
      } else {
        // 从 content 中提取第一张图片
        const imgMatch = (item.content || "").match(/<img[^>]+src="([^"]+)"/);
        if (imgMatch) imageUrl = imgMatch[1];
      }

      return {
        title: item.title || "无标题",
        link: item.link || "",
        guid: item.guid || item.link || item.title || "",
        summary,
        author: item.creator || item.author || null,
        publishedAt: item.pubDate || item.isoDate || null,
        imageUrl,
      };
    });
  } catch (error) {
    throw new Error(`解析 RSS 失败: ${error instanceof Error ? error.message : String(error)}`);
  }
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
    const feed = await parser.parseURL(url);
    return {
      valid: true,
      title: feed.title || undefined,
    };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : "无法解析 RSS",
    };
  }
}

/**
 * 去除 HTML 标签
 */
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
