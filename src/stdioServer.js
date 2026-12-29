import readline from 'node:readline'

import { BatchUrlProcessor } from './batchUrlProcessor.js'
import { HtmlMarkdownConverter } from './htmlMarkdownConverter.js'
import { McpStandbyServer } from './mcpStandbyServer.js'
import { MetadataExtractor } from './metadataExtractor.js'

/**
 * Line-delimited JSON-RPC 2.0 STDIO transport adapter for local MCP clients
 * (Claude Desktop, Cursor, Windsurf) reusing the shared McpStandbyServer core.
 */
export class McpStdioTransport {
  constructor(rpcHandler, inputStream = process.stdin, outputStream = process.stdout) {
    this._rpcHandler = rpcHandler
    this._input = inputStream
    this._output = outputStream
  }

  /**
   * Process a single line-delimited JSON-RPC message and return optional JSON response.
   */
  async processLine(rawLine) {
    const trimmed = String(rawLine ?? '').trim()
    if (!trimmed) {
      return null
    }

    let request
    try {
      request = JSON.parse(trimmed)
    } catch (error) {
      return JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: error.message }
      })
    }

    if (
      request &&
      request.id === undefined &&
      typeof request.method === 'string' &&
      request.method.startsWith('notifications/')
    ) {
      return null
    }

    const response = await this._rpcHandler.handleRpcPayload(request)
    return JSON.stringify(response)
  }

  /**
   * Start listening on stdin and emitting JSON-RPC responses on stdout.
   */
  start() {
    const rl = readline.createInterface({
      input: this._input,
      crlfDelay: Infinity
    })

    rl.on('line', async (line) => {
      const reply = await this.processLine(line)
      if (reply !== null) {
        this._output.write(`${reply}\n`)
      }
    })

    return rl
  }
}

const isDirectExecution =
  process.argv[1] && process.argv[1].endsWith('stdioServer.js')

if (isDirectExecution) {
  const processor = new BatchUrlProcessor(
    globalThis.fetch.bind(globalThis),
    new MetadataExtractor(),
    new HtmlMarkdownConverter()
  )
  const coreServer = new McpStandbyServer(processor, null)
  const transport = new McpStdioTransport(coreServer)
  transport.start()
}
