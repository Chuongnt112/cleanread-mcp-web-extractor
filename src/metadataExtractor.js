/**
 * Extracts structured page metadata, headings, and canonical links from HTML
 * without heavy browser dependencies to keep Apify compute margins high.
 */
export class MetadataExtractor {
  /**
   * Parse title, meta description, canonical URL, OpenGraph tags, and links.
   */
  extract(html, baseUrl) {
    const source = String(html ?? '')
    return {
      title: this._extractTitle(source),
      description: this._extractMetaContent(source, 'description') ||
        this._extractMetaProperty(source, 'og:description'),
      canonicalUrl: this._extractCanonical(source, baseUrl),
      ogTitle: this._extractMetaProperty(source, 'og:title'),
      language: this._extractLanguage(source),
      headings: this._extractHeadings(source),
      links: this._extractLinks(source, baseUrl)
    }
  }

  _extractTitle(html) {
    const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    return match ? this._cleanText(match[1]) : ''
  }

  _extractLanguage(html) {
    const match = html.match(/<html[^>]*\blang=["']([^"']+)["']/i)
    return match ? match[1].trim() : ''
  }

  _extractMetaContent(html, name) {
    const pattern = new RegExp(
      `<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]+name=["']${name}["']`,
      'i'
    )
    const match = html.match(pattern)
    return match ? this._cleanText(match[1] || match[2] || '') : ''
  }

  _extractMetaProperty(html, property) {
    const pattern = new RegExp(
      `<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${property}["']`,
      'i'
    )
    const match = html.match(pattern)
    return match ? this._cleanText(match[1] || match[2] || '') : ''
  }

  _extractCanonical(html, baseUrl) {
    const match = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)
    if (!match) {
      return baseUrl
    }
    return this._resolveUrl(match[1], baseUrl)
  }

  _extractHeadings(html) {
    const headings = []
    const regex = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi
    let match = regex.exec(html)
    while (match !== null && headings.length < 30) {
      const text = this._cleanText(match[2])
      if (text) {
        headings.push({ level: Number(match[1]), text })
      }
      match = regex.exec(html)
    }
    return headings
  }

  _extractLinks(html, baseUrl) {
    const seen = new Set()
    const links = []
    const regex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi
    let match = regex.exec(html)
    while (match !== null && links.length < 50) {
      const resolved = this._resolveUrl(match[1], baseUrl)
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved)
        links.push({
          href: resolved,
          text: this._cleanText(match[2]).slice(0, 120)
        })
      }
      match = regex.exec(html)
    }
    return links
  }

  _resolveUrl(candidate, baseUrl) {
    try {
      const parsed = new URL(candidate, baseUrl)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString()
      }
      return ''
    } catch {
      return ''
    }
  }

  _cleanText(raw) {
    return String(raw ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
  }
}

