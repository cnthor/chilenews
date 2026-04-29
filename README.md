# Chile Hot News Worker

极简 Cloudflare Worker：每日自动抓取智利热点新闻并翻译成中文展示。

## 功能
- 抓取来源：Meganoticias、CHV Noticias、T13、BioBioChile、24 Horas（基于 RSS）。
- 去重：按标题归一化去重。
- 排序：关键词热度 + 发布时间新鲜度综合评分。
- 输出：Top 10 新闻，支持中文翻译（Cloudflare AI 可选）。
- 定时：每天 15:00 UTC 自动刷新（约智利中午，冬夏令时会有偏差）。

## 部署
1. 安装依赖：
   ```bash
   npm install
   ```
2. 创建 KV 并替换 `wrangler.toml` 的 `id`。
3. 可选：在 Worker 中绑定 AI（binding 名称：`AI`）用于西语转中文。
4. 部署：
   ```bash
   npm run deploy
   ```

## API
- `GET /api/daily` 获取最新 Top10 数据
- `POST /api/refresh` 手动触发刷新
