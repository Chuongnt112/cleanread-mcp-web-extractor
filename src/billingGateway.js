/**
 * Wraps Apify SDK v3 Pay-per-Event charging behind a clean injectable gateway
 * so business logic stays testable offline and respects user spending caps.
 */
export class ApifyBillingGateway {
  constructor(actorSdk) {
    this._actor = actorSdk
  }

  /**
   * Charge a named Pay-per-Event billing unit and report charged count.
   */
  async charge(eventName, count = 1, idempotencyKey = undefined) {
    if (!this._actor || typeof this._actor.charge !== 'function') {
      return { chargedCount: count, limitReached: false }
    }

    try {
      const payload = idempotencyKey
        ? { eventName, count, idempotencyKey }
        : { eventName, count }
      const result = await this._actor.charge(payload)
      const chargedCount = Number(result?.chargedCount ?? count)
      const limitReached = Boolean(result?.eventChargeLimitReached)
      return {
        chargedCount,
        limitReached
      }
    } catch {
      // Allow local runs without console Pay-per-Event config to proceed cleanly.
      return { chargedCount: 0, limitReached: false }
    }
  }
}

