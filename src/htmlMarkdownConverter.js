/**
 * Converts HTML documents into clean, token-efficient Markdown for LLM context
 * windows by stripping navigation boilerplate, scripts, and styles.
 */
export class HtmlMarkdownConverter {
  /**
   * Convert raw HTML to normalized Markdown capped at maxChars.
   */
  convert(html, maxChars = 24000) {
    const focused = this._isolatePrimaryContent(String(html ?? ''))
    const stripped = this._stripNoiseElements(focused)
    const markdown = this._transformMarkup(stripped)
    const normalized = this._normalizeWhitespace(markdown)
    const truncated = normalized.length > maxChars
    const content = truncated ? `${normalized.slice(0, maxChars)}\n\n[TRUNCATED]` : normalized

    return {
      markdown: content,
      charCount: content.length,
      estimatedTokens: Math.ceil(content.length / 4),
      truncated
    }
  }

  _isolatePrimaryContent(html) {
    const mainMatch = html.match(/<(?:main|article)[^>]*>([\s\S]*?)<\/(?:main|article)>/i)
    if (mainMatch && mainMatch[1].trim().length > 120) {
      return mainMatch[1]
    }
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
    return bodyMatch ? bodyMatch[1] : html
  }

  _stripNoiseElements(html) {
    return html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|noscript|svg|iframe|nav|footer)[^>]*>[\s\S]*?<\/\1>/gi, '')
  }

  _transformMarkup(html) {
    return html
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
      .replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n#### $1\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
      .replace(/<(?:p|div|section|br|tr)[^>]*>/gi, '\n')
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
  }

  _normalizeWhitespace(text) {
    return text
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }
}

