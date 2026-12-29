/**
 * Validates public HTTP(S) URLs against SSRF private-network ranges and
 * processes URL batches into normalized LLM extraction records.
 */
export class BatchUrlProcessor {
  constructor(fetchImpl, metadataExtractor, markdownConverter) {
    this._fetch = fetchImpl
    this._metadata = metadataExtractor
    this._markdown = markdownConverter
  }

  /**
   * Extract a batch of URLs with per-URL isolation and SSRF protection.
   */
  async processBatch({ urls, maxCharsPerPage = 24000, includeLinks = true, timeoutMs = 12000 }) {
    const safeUrls = Array.isArray(urls) ? urls.slice(0, 25) : []
    const results = []

    for (const rawUrl of safeUrls) {
      results.push(
        await this._processSingleUrl(rawUrl, maxCharsPerPage, includeLinks, timeoutMs)
      )
    }

    const succeeded = results.filter((item) => item.ok).length
    return {
      totalRequested: safeUrls.length,
      succeeded,
      failed: safeUrls.length - succeeded,
      items: results
    }
  }

  async _processSingleUrl(rawUrl, maxCharsPerPage, includeLinks, timeoutMs) {
    const startedAt = Date.now()
    try {
      const validUrl = this._assertPublicHttpUrl(rawUrl)
      const html = await this._fetchHtml(validUrl, timeoutMs)
      const metadata = this._metadata.extract(html, validUrl)
      const converted = this._markdown.convert(html, maxCharsPerPage)

      if (!includeLinks) {
        delete metadata.links
      }

      return {
        ok: true,
        url: validUrl,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        metadata,
        markdown: converted.markdown,
        charCount: converted.charCount,
        estimatedTokens: converted.estimatedTokens,
        truncated: converted.truncated
      }
    } catch (error) {
      return {
        ok: false,
        url: String(rawUrl ?? ''),
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        error: error.message
      }
    }
  }

  _assertPublicHttpUrl(rawUrl) {
    const parsed = new URL(String(rawUrl ?? ''))
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported protocol: ${parsed.protocol}`)
    }
    const host = parsed.hostname.toLowerCase()
    const blockedHosts = [
      'localhost',
      '127.0.0.1',
      '0.0.0.0',
      '::1',
      '169.254.169.254'
    ]
    if (
      blockedHosts.includes(host) ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local')
    ) {
      throw new Error(`Blocked private or loopback host: ${host}`)
    }
    return parsed.toString()
  }

  async _fetchHtml(url, timeoutMs) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await this._fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
          'User-Agent': 'CleanReadMCP/1.0 (+https://apify.com/store)'
        }
      })
      if (!response.ok) {
        throw new Error(`Upstream HTTP ${response.status}`)
      }
      return await response.text()
    } finally {
      clearTimeout(timer)
    }
  }
}

