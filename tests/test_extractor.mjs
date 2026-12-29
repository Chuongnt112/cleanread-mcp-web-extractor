import assert from 'node:assert/strict'

import { BatchUrlProcessor } from '../src/batchUrlProcessor.js'
import { ApifyBillingGateway } from '../src/billingGateway.js'
import { HtmlMarkdownConverter } from '../src/htmlMarkdownConverter.js'
import { McpStandbyServer } from '../src/mcpStandbyServer.js'
import { McpStdioTransport } from '../src/stdioServer.js'
import { MetadataExtractor } from '../src/metadataExtractor.js'

class CleanReadExtractorTestSuite {
  async runAll() {
    await this._testHtmlConversionAndMetadata()
    await this._testSsrfProtectionBlocksPrivateNetworks()
    await this._testMcpRpcEndToEndAndBillingEvents()
    await this._testBillingGatewayRespectsEventChargeLimitFlag()
    await this._testStdioTransportInitializeAndToolsList()
    await this._testStandbyReadinessProbeHttp()
    console.log('ALL APIFY CLEANREAD MCP ACTOR TESTS PASSED')
  }

  async _testHtmlConversionAndMetadata() {
    const html = `
      <html lang="en">
        <head>
          <title>Sample AI Docs</title>
          <meta name="description" content="Clean documentation page">
          <link rel="canonical" href="https://docs.example.com/guide">
        </head>
        <body>
          <nav>Ignore Navigation</nav>
          <main>
            <h1>Getting Started</h1>
            <p>Install via <code>npm install</code> and read <a href="/api">API Ref</a>.</p>
            <ul><li>Zero browser overhead</li><li>Token optimized</li></ul>
          </main>
          <script>alert('noise')</script>
        </body>
      </html>
    `
    const metadata = new MetadataExtractor().extract(html, 'https://docs.example.com/start')
    const converted = new HtmlMarkdownConverter().convert(html, 5000)

    assert.equal(metadata.title, 'Sample AI Docs')
    assert.equal(metadata.description, 'Clean documentation page')
    assert.equal(metadata.canonicalUrl, 'https://docs.example.com/guide')
    assert.equal(metadata.links[0].href, 'https://docs.example.com/api')
    assert.equal(converted.markdown.includes('# Getting Started'), true)
    assert.equal(converted.markdown.includes('Ignore Navigation'), false)
    assert.equal(converted.markdown.includes('alert('), false)
  }

  async _testSsrfProtectionBlocksPrivateNetworks() {
    let fetchInvoked = false
    const mockFetch = async () => {
      fetchInvoked = true
      return { ok: true, text: async () => '<html><body>Secret</body></html>' }
    }
    const processor = new BatchUrlProcessor(
      mockFetch,
      new MetadataExtractor(),
      new HtmlMarkdownConverter()
    )

    const result = await processor.processBatch({
      urls: ['http://127.0.0.1:8080/admin', 'http://169.254.169.254/latest/meta-data']
    })

    assert.equal(fetchInvoked, false, 'Private IPs must never trigger fetch')
    assert.equal(result.succeeded, 0)
    assert.equal(result.failed, 2)
  }

  async _testMcpRpcEndToEndAndBillingEvents() {
    const charged = []
    const mockSdk = {
      async charge({ eventName, count }) {
        charged.push({ eventName, count })
        return { chargedCount: count }
      }
    }
    const mockFetch = async () => ({
      ok: true,
      text: async () => '<html><head><title>Pricing</title></head><body><main><h1>Pro Plan</h1><p>$29/mo</p></main></body></html>'
    })
    const processor = new BatchUrlProcessor(
      mockFetch,
      new MetadataExtractor(),
      new HtmlMarkdownConverter()
    )
    const server = new McpStandbyServer(processor, new ApifyBillingGateway(mockSdk))

    const initResp = await server.handleRpcPayload({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    assert.equal(initResp.result.serverInfo.name, 'cleanread-mcp-web-extractor')

    const toolsResp = await server.handleRpcPayload({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    assert.equal(toolsResp.result.tools[0].name, 'extract_urls_to_markdown')

    const callResp = await server.handleRpcPayload({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'extract_urls_to_markdown',
        arguments: { urls: ['https://saas.example.com/pricing'] }
      }
    })

    const parsed = JSON.parse(callResp.result.content[0].text)
    assert.equal(parsed.succeeded, 1)
    assert.equal(parsed.items[0].metadata.title, 'Pricing')
    assert.deepEqual(charged, [
      { eventName: 'mcp-tool-call', count: 1 }
    ])
  }

  async _testBillingGatewayRespectsEventChargeLimitFlag() {
    const unpricedSdk = {
      async charge() {
        return { chargedCount: 0, eventChargeLimitReached: false }
      }
    }
    const cappedSdk = {
      async charge() {
        return { chargedCount: 0, eventChargeLimitReached: true }
      }
    }

    const unpricedResult = await new ApifyBillingGateway(unpricedSdk).charge('page-extracted', 1)
    assert.equal(unpricedResult.limitReached, false)

    const cappedResult = await new ApifyBillingGateway(cappedSdk).charge('page-extracted', 1)
    assert.equal(cappedResult.limitReached, true)
  }

  async _testStdioTransportInitializeAndToolsList() {
    const processor = new BatchUrlProcessor(
      async () => ({ ok: true, text: async () => '<h1>Stdio OK</h1>' }),
      new MetadataExtractor(),
      new HtmlMarkdownConverter()
    )
    const core = new McpStandbyServer(processor, null)
    const transport = new McpStdioTransport(core)

    const initLine = await transport.processLine(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    )
    const initObj = JSON.parse(initLine)
    assert.equal(initObj.result.serverInfo.name, 'cleanread-mcp-web-extractor')

    const notifLine = await transport.processLine(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
    )
    assert.equal(notifLine, null)

    const listLine = await transport.processLine(
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    )
    const listObj = JSON.parse(listLine)
    assert.equal(listObj.result.tools[0].name, 'extract_urls_to_markdown')
  }

  async _testStandbyReadinessProbeHttp() {
    const processor = new BatchUrlProcessor(
      async () => ({ ok: true, text: async () => '<h1>OK</h1>' }),
      new MetadataExtractor(),
      new HtmlMarkdownConverter()
    )
    const server = new McpStandbyServer(processor, new ApifyBillingGateway(null))
    const port = 18771
    await server.start(port)
    try {
      const probeRes = await fetch(`http://127.0.0.1:${port}/`, {
        headers: { 'x-apify-container-server-readiness-probe': '1' }
      })
      assert.equal(probeRes.status, 200)
      assert.equal(await probeRes.text(), 'Ready')

      const rpcRes = await fetch(`http://127.0.0.1:${port}/mcp?token=standby_demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list' })
      })
      assert.equal(rpcRes.status, 200)
      const body = await rpcRes.json()
      assert.equal(body.result.tools[0].name, 'extract_urls_to_markdown')

      const notifRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
      })
      assert.equal(notifRes.status, 202)
    } finally {
      await server.stop()
    }
  }
}

const suite = new CleanReadExtractorTestSuite()
suite.runAll()
