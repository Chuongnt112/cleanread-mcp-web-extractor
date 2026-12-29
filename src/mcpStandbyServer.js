import http from 'node:http'

/**
 * Lightweight JSON-RPC 2.0 MCP Server adapter over Streamable HTTP
 * supporting Apify Standby readiness probes and Pay-per-Event billing.
 */
export class McpStandbyServer {
  constructor(batchProcessor, billingGateway) {
    this._processor = batchProcessor
    this._billing = billingGateway
    this._server = null
  }

  /**
   * Handle a single JSON-RPC 2.0 MCP request payload.
   */
  async handleRpcPayload(payload) {
    const id = payload?.id ?? null
    const method = payload?.method

    if (method === 'initialize') {
      return this._rpcSuccess(id, {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'cleanread-mcp-web-extractor', version: '1.0.0' },
        capabilities: { tools: {} }
      })
    }

    if (method === 'notifications/initialized') {
      return this._rpcSuccess(id, {})
    }

    if (method === 'tools/list') {
      return this._rpcSuccess(id, { tools: this._describeTools() })
    }

    if (method === 'tools/call') {
      return this._handleToolCall(id, payload?.params ?? {})
    }

    return this._rpcError(id, -32601, `Method not found: ${String(method)}`)
  }

  /**
   * Start listening on the configured Apify Standby HTTP port.
   */
  start(port = 4321) {
    this._server = http.createServer((req, res) => {
      this._routeHttpRequest(req, res)
    })
    return new Promise((resolve) => {
      this._server.listen(port, () => resolve(port))
    })
  }

  /**
   * Stop the HTTP server cleanly.
   */
  stop() {
    if (!this._server) {
      return Promise.resolve()
    }
    return new Promise((resolve) => this._server.close(() => resolve()))
  }

  async _handleToolCall(id, params) {
    const toolName = params.name
    const args = params.arguments ?? {}

    if (toolName !== 'extract_urls_to_markdown') {
      return this._rpcError(id, -32602, `Unknown tool: ${String(toolName)}`)
    }

    const batch = await this._processor.processBatch({
      urls: args.urls,
      maxCharsPerPage: args.maxCharsPerPage ?? 24000,
      includeLinks: args.includeLinks ?? true,
      timeoutMs: args.timeoutMs ?? 12000
    })

    if (this._billing) {
      await this._billing.charge('mcp-tool-call', 1)
    }

    return this._rpcSuccess(id, {
      content: [
        {
          type: 'text',
          text: JSON.stringify(batch, null, 2)
        }
      ],
      isError: batch.succeeded === 0 && batch.totalRequested > 0
    })
  }

  _describeTools() {
    return [
      {
        name: 'extract_urls_to_markdown',
        description:
          'Fetch up to 25 public URLs and return clean LLM-ready Markdown plus structured title, OpenGraph, headings, and outbound links.',
        inputSchema: {
          type: 'object',
          required: ['urls'],
          properties: {
            urls: {
              type: 'array',
              items: { type: 'string' },
              minItems: 1,
              maxItems: 25
            },
            maxCharsPerPage: { type: 'integer', default: 24000 },
            includeLinks: { type: 'boolean', default: true }
          }
        }
      }
    ]
  }

  async _routeHttpRequest(req, res) {
    // Apify Standby container readiness probe MUST return HTTP 200 immediately.
    if (req.headers['x-apify-container-server-readiness-probe']) {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('Ready')
      return
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, this._corsHeaders())
      res.end()
      return
    }

    const pathname = this._extractPathname(req.url)

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/')) {
      return this._sendJson(res, 200, {
        status: 'ok',
        service: 'cleanread-mcp-web-extractor',
        mcpEndpoint: '/mcp',
        tools: this._describeTools().map((tool) => tool.name)
      })
    }

    if (req.method === 'POST' && (pathname === '/mcp' || pathname === '/')) {
      try {
        const body = await this._readBody(req)
        const rpcRequest = JSON.parse(body)
        if (rpcRequest && rpcRequest.id === undefined && typeof rpcRequest.method === 'string' && rpcRequest.method.startsWith('notifications/')) {
          res.writeHead(202, this._corsHeaders())
          res.end()
          return
        }
        const rpcResponse = await this.handleRpcPayload(rpcRequest)
        return this._sendJson(res, 200, rpcResponse)
      } catch (error) {
        return this._sendJson(res, 400, this._rpcError(null, -32700, error.message))
      }
    }

    return this._sendJson(res, 404, { error: 'Not Found' })
  }

  _extractPathname(rawUrl) {
    try {
      return new URL(rawUrl || '/', 'http://localhost').pathname
    } catch {
      return '/'
    }
  }

  _readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
      req.on('error', reject)
    })
  }

  _corsHeaders() {
    return {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, Mcp-Session-Id'
    }
  }

  _sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json',
      ...this._corsHeaders()
    })
    res.end(JSON.stringify(payload))
  }

  _rpcSuccess(id, result) {
    return { jsonrpc: '2.0', id, result }
  }

  _rpcError(id, code, message) {
    return { jsonrpc: '2.0', id, error: { code, message } }
  }
}
