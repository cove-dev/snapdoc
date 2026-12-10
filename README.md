# snapdoc

把截图变成结构化 Markdown 的小工具。传一张图，回来一张表 / 一段要点 / 一份账单明细。

**在线试用：https://snapdoc.cove778.com**

![snapdoc 首页](screenshot.png)

## 它解决什么

截图里的信息（账单、报表、控制台报错、App 设置页、论文表格）要转成能粘进笔记或文档的东西，手工敲一遍太蠢，通用聊天窗口又要来回贴图 + 写提示词。

snapdoc 只做这一件事：**一张图进去，一段 Markdown 出来**，四种预设：

| 模式 | 输出 |
| --- | --- |
| 自动判断 | 表格 → 表格；界面 → 标题 + 要点 + 原文 |
| 只要表格 | 只输出 Markdown 表格，不带废话 |
| 账单/收据 | 摘要行 + 明细表 + 备注（支付方式、单号） |
| 日志/报错 | 结论 + 要点 + 原文代码块 |

![提取结果](screenshot-result.png)

## 实现

一个文件，一个 Worker，零依赖、零构建：

- **运行在 Cloudflare Workers**（免费档足够），单个 `worker.js` 包含页面与 API
- **识别用 Gemini 多模态**（默认 `gemini-3.8-flash`），走原生 `generateContent` + `inline_data`
- **图片在浏览器侧压缩**：canvas 缩到长边 ≤1600px、JPEG 0.86，再上传；避开 Worker 免费档 10ms CPU 限制（服务端不做 base64、不碰图片解码）
- **图片不落盘**：只在内存里直传模型，无 R2、无日志
- **限流**：KV 按 IP 每天 20 次 + 全站每天 200 次，防公开 demo 被刷
- **可选 Turnstile**：设置 `TURNSTILE_SECRET` / `TURNSTILE_SITEKEY` 两个变量即启用（managed + interaction-only，正常浏览无感）；不设则跳过验证

## 自己部署

```bash
# 1. 准备：Cloudflare 账号 + 一个 zone + Gemini API key
# 2. 建 KV namespace 存限流计数
curl -X POST "https://api.cloudflare.com/client/v4/accounts/$ACC/storage/kv/namespaces" \
  -H "Authorization: Bearer $CF" -d '{"title":"snapdoc_rate"}'
# 3. 部署（改 deploy.sh 里的 ACC / ZONE_NAME / HOST）
KVNS=<namespace-id> ./deploy.sh
# 4. 自检：抓线上页面，检查内联脚本语法
./check.sh snapdoc.example.com
```

换模型只改 Worker 环境变量 `MODEL`（任何 Gemini 多模态型号）；换供应商则改 `worker.js` 里那一次 `fetch` 的端点与请求体，UI 不用动。

## 已知边界

- 单图 ≤8MB，超长截图会被压到长边 1600px，字太小可能识别不准
- 免费版走的是公开 demo 额度，一天 20 次；自建不受限
- 模型会写 `[看不清]`，不会编内容 —— 但表格数字仍建议人工核对一遍

## License

MIT
