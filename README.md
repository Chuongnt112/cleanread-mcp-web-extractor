# CleanRead MCP — Multi-URL Web to LLM Markdown & Structured Metadata

[![Run on Apify Store](https://img.shields.io/badge/Apify%20Store-CleanRead%20MCP-00C27A?style=flat-square)](https://apify.com/izzy33/cleanread-mcp-web-extractor)
[![Chuongnt112/cleanread-mcp-web-extractor MCP server](https://glama.ai/mcp/servers/Chuongnt112/cleanread-mcp-web-extractor/badges/score.svg)](https://glama.ai/mcp/servers/Chuongnt112/cleanread-mcp-web-extractor)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

Convert up to **25 public web pages per call** into clean, token-optimized **Markdown** and structured **metadata** (page title, meta description, canonical URL, OpenGraph tags, headings hierarchy, and deduplicated outbound links) — delivered as both a **hosted Apify Actor + Streamable HTTP MCP Server** and an **open-source self-hostable MCP server** (STDIO & HTTP).

Engineered on pure lightweight HTTP without headless browser bloat, CleanRead MCP runs comfortably on **256 MB RAM** with sub-second per-page latency (~60–160 ms/page), dramatically reducing token waste and compute costs for AI coding agents, RAG pipelines, and n8n workflows.

---

## Key Capabilities

- **LLM-Ready Markdown Extraction:** Strips `<nav>`, `<footer>`, `<script>`, `<style>`, `<svg>`, and `<iframe>` noise while isolating `<main>` / `<article>` content with configurable `maxCharsPerPage` token budgets.
- **Structured Metadata & Link Graph:** Extracts `title`, `description`, `canonicalUrl`, `ogTitle`, `language`, `headings`, `links`, `charCount`, and `estimatedTokens` for every page.
- **Dual Deployment Modes:** Use instantly via hosted **Apify Store Standby MCP** (`https://apify.com/izzy33/cleanread-mcp-web-extractor`) with zero server maintenance, or self-host locally over **STDIO** (`npm run mcp:stdio`) or **Streamable HTTP** (`npm run standby`).
- **Enterprise-Safe SSRF Guard:** Automatically blocks loopback (`localhost`, `127.0.0.1`, `::1`), cloud metadata (`169.254.169.254`), and RFC-1918 private network ranges (`10.x`, `172.16-31.x`, `192.168.x`) before dispatching any outbound request.
- **Per-URL Fault Isolation:** A single timed-out or blocked URL never crashes your batch — failed URLs are isolated in run summaries and never billed on Apify Store.

---

## Glama MCP Directory & Online Inspector

Inspect CleanRead MCP on the [Glama MCP Server Directory](https://glama.ai/mcp/servers/Chuongnt112/cleanread-mcp-web-extractor), where you can:

- browse the server's tools (`extract_urls_to_markdown`) and check its automated quality and security score
- test the server online using [MCP Inspector](https://glama.ai/mcp/inspector) before connecting it to your agent

<a href="https://glama.ai/mcp/servers/Chuongnt112/cleanread-mcp-web-extractor">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/Chuongnt112/cleanread-mcp-web-extractor/badge" alt="CleanRead MCP Server on Glama" />
</a>

---

## Option 1: Connect Hosted Streamable HTTP MCP (Apify Store — Zero Setup)

Hosted Actor page: **https://apify.com/izzy33/cleanread-mcp-web-extractor**

### Claude Desktop / Cursor / Windsurf (`mcp.json`)

```json
{
  "mcpServers": {
    "cleanread-mcp": {
      "url": "https://izzy33--cleanread-mcp-web-extractor.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_API_TOKEN>"
      }
    }
  }
}
```

### Claude Code CLI

```bash
claude mcp add --transport http cleanread-mcp https://izzy33--cleanread-mcp-web-extractor.apify.actor/mcp \
  --header "Authorization: Bearer <YOUR_APIFY_API_TOKEN>"
```

### n8n Automation Template

Import [`examples/n8n-workflow.json`](examples/n8n-workflow.json) directly into **n8n** and set `APIFY_API_TOKEN` to batch-convert up to 25 URLs per HTTP call via Apify Datasets.

---

## Option 2: Self-Host Locally (STDIO or Streamable HTTP)

Requires **Node.js >= 20**.

```bash
git clone https://github.com/Chuongnt112/cleanread-mcp-web-extractor.git
cd cleanread-mcp-web-extractor
npm install
npm test
```

### Local STDIO Mode (Claude Desktop / Cursor)

```json
{
  "mcpServers": {
    "cleanread-mcp-local": {
      "command": "node",
      "args": ["/absolute/path/to/cleanread-mcp-web-extractor/src/stdioServer.js"]
    }
  }
}
```

### Local Streamable HTTP Mode

```bash
npm run standby
# Listening on http://localhost:4321/mcp (and GET /health)
```

---

## Exposed MCP Tool

- **`extract_urls_to_markdown`**
  - `urls` (`string[]`, required, 1–25 public HTTP/HTTPS URLs)
  - `maxCharsPerPage` (`integer`, default `24000`, range `500–200000`)
  - `includeLinks` (`boolean`, default `true`)
  - `timeoutMs` (`integer`, default `12000`, range `2000–30000`)

---

## Batch Input & Output Example

### Input

```json
{
  "urls": [
    "https://example.com",
    "https://docs.apify.com/platform/actors"
  ],
  "maxCharsPerPage": 24000,
  "includeLinks": true,
  "timeoutMs": 12000
}
```

### Structured Output

```json
{
  "ok": true,
  "url": "https://example.com/",
  "fetchedAt": "2026-12-29T13:07:12.964Z",
  "durationMs": 60,
  "metadata": {
    "title": "Example Domain",
    "description": "",
    "canonicalUrl": "https://example.com/",
    "ogTitle": "",
    "language": "",
    "headings": [],
    "links": []
  },
  "markdown": "This domain is for use in documentation examples without needing permission.",
  "charCount": 156,
  "estimatedTokens": 39,
  "truncated": false
}
```

---

## Hosted Apify Store Pay-Per-Event Pricing

When running the managed version on [Apify Store](https://apify.com/izzy33/cleanread-mcp-web-extractor), you pay strictly for successful extractions — failed or SSRF-blocked URLs are never charged:

| Event | Base Price (USD, Store Discounts Apply) | When Charged |
| --- | ---: | --- |
| `Successfully Extracted Page` (`apify-default-dataset-item`) | `$0.005` (from `$0.0035` tiered) | Per URL cleanly extracted into Markdown & metadata |
| `Actor Run Start` (`actor-start`) | `$0.002` (from `$0.0014` tiered) | Once per batch Actor run startup |
| `MCP Standby Tool Call` (`mcp-tool-call`) | `$0.006` (from `$0.0042` tiered) | Per live MCP Standby tool call over `/mcp` |

---

## More Lightweight 256 MB HTTP & MCP Actors by `izzy33`

- **[AppPulse MCP](https://apify.com/izzy33/apppulse-store-reviews-mcp)** — Google Play & Apple App Store reviews, details & ASO version-regression insights.
- **[LeadStack MCP](https://apify.com/izzy33/leadstack-contacts-tech-mcp)** — B2B website email, phone, social profile & 45+ tech stack finder.
- **[GeoAudit MCP](https://apify.com/izzy33/geoaudit-seo-ai-readiness-mcp)** — Technical SEO, GEO/AI crawler readiness (8 AI bots), `llms.txt`, sitemaps & security auditor.
- **[FeedPulse MCP](https://apify.com/izzy33/feedpulse-rss-hn-github-mcp)** — Multi-source RSS/Atom, Hacker News & GitHub Releases AI digest aggregator.

---

## License

MIT License — see [LICENSE](LICENSE).
