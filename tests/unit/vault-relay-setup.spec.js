import { describe, expect, it } from 'vitest'
import { relayOperatorCommands, relayOperatorMarkdown } from '../../src/services/vaultRelaySetup'

describe('relay operator handoff', () => {
  it('builds the documented clone, init, doctor and run sequence', () => {
    const result = relayOperatorCommands({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'alice-relay',
      bundleName: 'banksia-relay-alice-2026-11.json'
    })

    expect(result.repoUrl).toBe('https://github.com/ausbitbank/banksia-vault-relay')
    expect(result.text).toContain('git clone https://github.com/ausbitbank/banksia-vault-relay.git')
    expect(result.text).toContain('npm ci')
    expect(result.text).toContain(
      'node dist/cli.js init --blog alice --product alice/membership --relay-account alice-relay --bundle ./banksia-relay-alice-2026-11.json'
    )
    expect(result.text).toContain('node dist/cli.js doctor')
    expect(result.text).toContain('node dist/cli.js run --dry-run')
    expect(result.text).toContain('node dist/cli.js run')
  })

  it('falls back to interactive init when details are missing', () => {
    const result = relayOperatorCommands({})
    expect(result.text).toContain('node dist/cli.js init')
    expect(result.text).not.toContain('--blog')
  })

  it('quotes values that need shell escaping', () => {
    const result = relayOperatorCommands({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'alice relay',
      bundleName: "alice's bundle.json"
    })
    expect(result.text).toContain("--relay-account 'alice relay'")
    expect(result.text).toContain("--bundle './alice'\\''s bundle.json'")
  })

  it('provides a Markdown block for support threads', () => {
    const markdown = relayOperatorMarkdown({ blog: 'alice', product: 'alice/membership', relayAccount: 'alice-relay' })
    expect(markdown).toContain('```bash')
    expect(markdown).toContain('Self-hosted relay: https://github.com/ausbitbank/banksia-vault-relay')
  })
})
