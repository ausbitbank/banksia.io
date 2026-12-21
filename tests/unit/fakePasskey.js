import { toBase64Url } from '../../src/services/passkeyPrf'

/**
 * Minimal WebAuthn authenticator double for unit tests. It implements the PRF
 * extension surface passkeyPrf.js uses and exposes enrolled entries so tests
 * can simulate a wrong passkey or tamper with the returned PRF output.
 */
export function installFakePasskeys () {
  const originalPublicKeyCredential = Object.getOwnPropertyDescriptor(globalThis, 'PublicKeyCredential')
  const originalCredentials = Object.getOwnPropertyDescriptor(globalThis.navigator, 'credentials')
  const entries = new Map()
  let selectedCredentialId = ''

  const credentials = {
    create: async ({ publicKey }) => {
      const rawId = new Uint8Array(16)
      globalThis.crypto.getRandomValues(rawId)
      const credentialId = toBase64Url(rawId)
      const prfSalt = toBase64Url(publicKey.extensions.prf.eval.first)
      const prfOutput = new Uint8Array(32)
      globalThis.crypto.getRandomValues(prfOutput)
      entries.set(credentialId, {
        credentialId,
        rawId,
        prfSalt,
        prfOutput,
        transports: ['internal']
      })
      return {
        rawId,
        response: { getTransports: () => ['internal'] },
        getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: prfOutput } } })
      }
    },
    get: async ({ publicKey }) => {
      const prf = publicKey.extensions && publicKey.extensions.prf
      const allowedIds = (publicKey.allowCredentials || []).map(item => toBase64Url(new Uint8Array(item.id)))
      const candidates = allowedIds.length
        ? allowedIds.map(id => entries.get(id)).filter(Boolean)
        : [...entries.values()]
      if (!candidates.length) {
        const error = new Error('No matching passkey.')
        error.name = 'NotAllowedError'
        throw error
      }
      const entry = candidates.find(item => item.credentialId === selectedCredentialId) || candidates[0]
      let salt
      if (prf && prf.eval && prf.eval.first) {
        salt = toBase64Url(prf.eval.first)
      } else if (prf && prf.evalByCredential) {
        if (!allowedIds.length) {
          const error = new Error('evalByCredential requires allowCredentials.')
          error.name = 'NotSupportedError'
          throw error
        }
        const target = prf.evalByCredential[entry.credentialId]
        if (!target || !target.first) {
          const error = new Error('A different passkey was selected.')
          error.name = 'NotAllowedError'
          throw error
        }
        salt = toBase64Url(target.first)
      }
      if (!salt || salt !== entry.prfSalt) {
        const error = new Error('PRF salt does not match the enrolled credential.')
        error.name = 'NotAllowedError'
        throw error
      }
      return {
        rawId: entry.rawId,
        getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: entry.prfOutput } } })
      }
    }
  }

  Object.defineProperty(globalThis, 'PublicKeyCredential', {
    value: class PublicKeyCredential {},
    configurable: true,
    writable: true
  })
  Object.defineProperty(globalThis.navigator, 'credentials', {
    value: credentials,
    configurable: true
  })

  return {
    credentials,
    entries,
    select (credentialId) {
      selectedCredentialId = credentialId || ''
    },
    byCredentialId (credentialId) {
      return entries.get(credentialId) || null
    },
    restore () {
      if (originalPublicKeyCredential) Object.defineProperty(globalThis, 'PublicKeyCredential', originalPublicKeyCredential)
      else delete globalThis.PublicKeyCredential
      if (originalCredentials) Object.defineProperty(globalThis.navigator, 'credentials', originalCredentials)
      else delete globalThis.navigator.credentials
    }
  }
}
