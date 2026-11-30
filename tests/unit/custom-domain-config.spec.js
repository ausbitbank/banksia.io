import { describe, expect, it } from 'vitest'
import { createConfig } from '../../deploy/custom-domains/config.mjs'

describe('custom-domain config', () => {
  it('uses CUSTOM_DOMAIN_HOST when set', () => {
    expect(createConfig({ CUSTOM_DOMAIN_HOST: '127.0.0.1', HOST: '0.0.0.0' }).host).toBe('127.0.0.1')
  })

  it('falls back to the container HOST so Docker port publishing works', () => {
    expect(createConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0')
  })

  it('defaults to loopback outside a container', () => {
    expect(createConfig({}).host).toBe('127.0.0.1')
  })

  it('defaults to the free loopback ports', () => {
    const config = createConfig({})
    expect(config.port).toBe(8784)
    expect(config.askPort).toBe(8785)
  })

  it('defaults the incremental payment scan', () => {
    const config = createConfig({})
    expect(config.historyActiveLimit).toBe(100)
    expect(config.paymentConfirmations).toBe(1)
  })
})
