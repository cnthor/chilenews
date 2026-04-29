type KVNamespace = {
  get(key: string, type: "json"): Promise<any>;
  put(key: string, value: string): Promise<void>;
};

type Ai = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
};

type ScheduledController = unknown;

interface Env {
  NEWS_KV: KVNamespace;
  AI?: Ai;
  TOP_N: string;
}

type NewsItem = {
  title: string;
  link: string;
  source: string;
  publishedAt?: string;
  summary?: string;
  score: number;
  titleZh?: string;
  summaryZh?: string;
};

const FEEDS = [
  { source: "Meganoticias", url: "https://www.meganoticias.cl/rss/" },
  { source: "CHV Noticias", url: "https://www.chvnoticias.cl/feed/" },
  { source: "TVN 24 Horas", url: "https://www.24horas.cl/rss" },
  { source: "T13", url: "https://www.t13.cl/rss" },
  { source: "BioBioChile", url: "https://www.biobiochile.cl/lista/categoria/nacional/feed" }
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/daily") {
      const data = await env.NEWS_KV.get("daily_top_news", "json");
      return json(data ?? { updatedAt: null, items: [] });
    }

    if (url.pathname === "/api/refresh" && request.method === "POST") {
      const result = await refreshNews(env);
      return json(result);
    }

    return new Response(renderHtml(), {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await refreshNews(env);
  }
};

async function refreshNews(env: Env) {
  const topN = Number(env.TOP_N || 10);
  const allItems = (await Promise.all(FEEDS.map(loadFeed))).flat();
  const deduped = dedupe(allItems);
  const ranked = deduped.sort((a, b) => b.score - a.score).slice(0, topN);

  for (const item of ranked) {
    item.titleZh = await translateToChinese(env, item.title);
    item.summaryZh = item.summary ? await translateToChinese(env, item.summary) : "";
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    items: ranked
  };

  await env.NEWS_KV.put("daily_top_news", JSON.stringify(payload));
  return payload;
}

async function loadFeed(feed: { source: string; url: string }): Promise<NewsItem[]> {
  try {
    const res = await fetch(feed.url, { headers: { "user-agent": "Mozilla/5.0 ChileNewsWorker" } });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRss(xml, feed.source);
  } catch {
    return [];
  }
}

function parseRss(xml: string, source: string): NewsItem[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  return items.map((raw) => {
    const title = decodeXml(tag(raw, "title"));
    const link = tag(raw, "link").trim();
    const summary = decodeXml(tag(raw, "description").replace(/<[^>]+>/g, "").trim());
    const publishedAt = tag(raw, "pubDate");
    return {
      source,
      title,
      link,
      summary,
      publishedAt,
      score: scoreItem({ title, summary, publishedAt })
    };
  }).filter((i) => i.title && i.link);
}

function tag(raw: string, name: string): string {
  const m = raw.match(new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`, "i"));
  return m?.[1] ?? "";
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupe(items: NewsItem[]): NewsItem[] {
  const map = new Map<string, NewsItem>();
  for (const item of items) {
    const key = normalize(item.title);
    const existing = map.get(key);
    if (!existing || item.score > existing.score) map.set(key, item);
  }
  return [...map.values()];
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function scoreItem(input: { title: string; summary?: string; publishedAt?: string }): number {
  const heatWords = ["urgente", "hoy", "último", "nacional", "policial", "accidente", "gobierno", "crisis"];
  const text = `${input.title} ${input.summary || ""}`.toLowerCase();
  const keywordScore = heatWords.reduce((acc, word) => acc + (text.includes(word) ? 5 : 0), 0);
  const ageBoost = input.publishedAt ? Math.max(0, 48 - hoursAgo(input.publishedAt)) : 0;
  return keywordScore + ageBoost;
}

function hoursAgo(dateText: string): number {
  const t = new Date(dateText).getTime();
  if (Number.isNaN(t)) return 48;
  return (Date.now() - t) / 1000 / 3600;
}

async function translateToChinese(env: Env, text: string): Promise<string> {
  if (!text) return "";
  if (!env.AI) return text;
  try {
    const out = await env.AI.run("@cf/meta/m2m100-1.2b", {
      text,
      source_lang: "es",
      target_lang: "zh"
    });
    return (out as { translated_text?: string }).translated_text ?? text;
  } catch {
    return text;
  }
}

function renderHtml() {
  return `<!doctype html>
<html lang="zh">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>智利热点日报</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:780px;margin:30px auto;padding:0 16px;background:#0b1020;color:#e5e7eb}
    h1{font-size:28px} .meta{color:#9ca3af;margin-bottom:20px}
    .card{background:#121a31;border:1px solid #293250;border-radius:12px;padding:14px 16px;margin-bottom:12px}
    .src{font-size:12px;color:#93c5fd}.title{font-weight:600;color:#fff}.summary{color:#d1d5db;font-size:14px}
    a{color:#60a5fa;text-decoration:none}
  </style>
</head>
<body>
  <h1>智利热点新闻 Top 10</h1>
  <div class="meta" id="meta">加载中...</div>
  <div id="list"></div>
  <script>
    fetch('/api/daily').then(r=>r.json()).then(data=>{
      document.getElementById('meta').textContent = data.updatedAt ? ('最近更新: ' + new Date(data.updatedAt).toLocaleString()) : '尚未生成日报';
      const el = document.getElementById('list');
      el.innerHTML = (data.items||[]).map((n,i)=>'<div class=\"card\">'
        + '<div class=\"src\">#' + (i+1) + ' · ' + n.source + '</div>'
        + '<div class=\"title\">' + (n.titleZh || n.title) + '</div>'
        + '<div class=\"summary\">' + (n.summaryZh || '') + '</div>'
        + '<a href=\"' + n.link + '\" target=\"_blank\">查看原文</a>'
        + '</div>').join('');
    })
  </script>
</body>
</html>`;
}


function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...(init.headers || {}) }
  });
}
