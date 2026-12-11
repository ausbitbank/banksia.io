import { describe, expect, it } from 'vitest'
import { createOperatorAuth, OperatorAuthError } from '../../deploy/analytics/operatorAuth.mjs'
import { generateRandomKeypair, signBufferData } from '../../src/services/hive/hiveTx.js'

const NOW = Date.parse('2026-12-03T12:00:00Z')

async function setup () {
  const key = await generateRandomKeypair()
  let now = NOW
  const auth = createOperatorAuth({
    hive: {
      fetchAccount: async () => ({
        posting: { key_auths: [[key.publicKey, 1]] }
      })
    },
    accounts: ['ausbitbank', 'banksia-io'],
    now: () => now,
    challengeTtlMs: 60_000,
    sessionTtlMs: 10 * 60_000
  })
  return {
    auth,
    key,
    advance: ms => { now += ms }
  }
}

describe('operator signature authentication', () => {
  it('only issues challenges to allowlisted accounts', async () => {
    const { auth } = await setup()
    expect(() => auth.challenge({ account: 'someone' }))
      .toThrow(OperatorAuthError)
    expect(auth.challenge({ account: '@ausbitbank' })).toMatchObject({
      account: 'ausbitbank'
    })
  })

  it('verifies a posting-key signature and issues a session', async () => {
    const { auth, key } = await setup()
    const issued = auth.challenge({ account: 'ausbitbank' })
    const signature = await signBufferData(issued.challenge, key.privateKey)

    const session = await auth.verify({
      account: 'ausbitbank',
      challenge: issued.challenge,
      signature
    })
    expect(session).toMatchObject({ account: 'ausbitbank' })
    expect(session.token).toBeTruthy()
    expect(auth.session(session.token)).toMatchObject({ account: 'ausbitbank' })
  })

  it('rejects challenge reuse and a mismatched signature', async () => {
    const { auth, key } = await setup()
    const issued = auth.challenge({ account: 'ausbitbank' })
    const signature = await signBufferData(issued.challenge, key.privateKey)
    await auth.verify({ account: 'ausbitbank', challenge: issued.challenge, signature })

    await expect(auth.verify({
      account: 'ausbitbank',
      challenge: issued.challenge,
      signature
    })).rejects.toMatchObject({ code: 'challenge_invalid' })

    const next = auth.challenge({ account: 'ausbitbank' })
    const other = await generateRandomKeypair()
    const wrong = await signBufferData(next.challenge, other.privateKey)
    await expect(auth.verify({
      account: 'ausbitbank',
      challenge: next.challenge,
      signature: wrong
    })).rejects.toMatchObject({ code: 'signature_invalid' })
  })

  it('expires challenges and sessions', async () => {
    const { auth, key, advance } = await setup()
    const issued = auth.challenge({ account: 'ausbitbank' })
    advance(61_000)
    const signature = await signBufferData(issued.challenge, key.privateKey)
    await expect(auth.verify({
      account: 'ausbitbank',
      challenge: issued.challenge,
      signature
    })).rejects.toMatchObject({ code: 'challenge_expired' })

    const fresh = auth.challenge({ account: 'ausbitbank' })
    const freshSignature = await signBufferData(fresh.challenge, key.privateKey)
    const session = await auth.verify({
      account: 'ausbitbank',
      challenge: fresh.challenge,
      signature: freshSignature
    })
    advance(11 * 60_000)
    expect(auth.session(session.token)).toBeNull()
  })
})
