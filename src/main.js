import { Actor } from 'apify'

import { BatchUrlProcessor } from './batchUrlProcessor.js'
import { ApifyBillingGateway } from './billingGateway.js'
import { HtmlMarkdownConverter } from './htmlMarkdownConverter.js'
import { McpStandbyServer } from './mcpStandbyServer.js'
import { MetadataExtractor } from './metadataExtractor.js'

/**
 * Production Apify Actor runner supporting both Apify Standby MCP server mode
 * and batch Dataset mode with Pay-per-Event Actor.charge() billing.
 */
class CleanReadActorRunner {
  constructor() {
    this._processor = new BatchUrlProcessor(
      globalThis.fetch.bind(globalThis),
      new MetadataExtractor(),
      new HtmlMarkdownConverter()
    )
    this._billing = new ApifyBillingGateway(Actor)
  }

  /**
   * Initialize Apify Actor lifecycle and route to Standby or Batch execution.
   */
  async execute() {
    await Actor.init()

    const isStandby = process.env.APIFY_META_ORIGIN === 'STANDBY'
    if (isStandby) {
      await this._runStandbyServer()
      return
    }

    await this._runBatchJob()
    await Actor.exit()
  }

  async _runStandbyServer() {
    const port = Number(
      Actor.config.get('standbyPort') ||
      process.env.ACTOR_WEB_SERVER_PORT ||
      process.env.ACTOR_STANDBY_PORT ||
      4321
    )
    const server = new McpStandbyServer(this._processor, this._billing)
    await server.start(port)
    console.log(`CleanRead MCP Standby Server ready on port ${port}`)
  }

  async _runBatchJob() {
    const input = (await Actor.getInput()) ?? { urls: ['https://example.com'] }
    await this._billing.charge('actor-start', 1)

    const batch = await this._processor.processBatch({
      urls: input.urls,
      maxCharsPerPage: input.maxCharsPerPage ?? 24000,
      includeLinks: input.includeLinks ?? true,
      timeoutMs: input.timeoutMs ?? 12000
    })

    const failedUrls = []
    for (const item of batch.items) {
      if (item.ok) {
        // Apify synthetic event 'apify-default-dataset-item' automatically bills each pushed page.
        await Actor.pushData(item)
      } else {
        failedUrls.push({ url: item.url, error: item.error })
      }
    }

    await Actor.setValue('OUTPUT', {
      totalRequested: batch.totalRequested,
      succeeded: batch.succeeded,
      failed: batch.failed,
      failedUrls
    })
  }
}

const runner = new CleanReadActorRunner()
runner.execute().catch(async (error) => {
  console.error(`Actor execution failed: ${error.message}`)
  await Actor.fail(error.message)
})
