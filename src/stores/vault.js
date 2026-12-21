// Reader state for Banksia Vault (banksia.vault@1).
//
// This store owns the per-page reader key mirror and the per-post unlock state.
// Plaintext lives in memory only: `lockPost`/`lockAll` drop it, a reload loses
// it, and nothing is written to localStorage, the service worker or analytics.
//
// The unlock path never generates a reader key for a visitor. A key exists only
// after the reader subscribes or imports a recovery file; otherwise the post
// stays behind the paywall.

import { normalizeAccountName } from 'src/utils/primitives'

import { defineStore } from 'pinia'
import {
  findGrantEntry,
  loadBulletinEntries,
  loadVaultParts,
  resolveBulletin,
  unlockSectionsWithGrants,
  unlockWithGrant,
  vaultStatusMessage,
  verifyBulletin
} from 'src/services/vault/vaultUnlock'
import { decryptVaultForEditStatus } from 'src/services/vault/vaultCompose'
import {
  enrollReaderKeyPasskey as enrollStoredReaderKeyPasskey,
  forgetReaderKey as forgetStoredReaderKey,
  getReaderKey,
  ensureReaderKey as ensureStoredReaderKey,
  exportReaderKeyRecovery,
  importReaderKeyRecovery,
  isReaderKeyUnlocked as isStoredReaderKeyUnlocked,
  listReaderKeys,
  lockReaderKey as lockStoredReaderKey,
  removeReaderKeyPasskey as removeStoredReaderKeyPasskey,
  unlockReaderKeyWithPasskey as unlockStoredReaderKeyWithPasskey
} from 'src/services/vault/vaultReaderKey'

const DEFAULT_POLL_TIMEOUT_MS = 120000
const DEFAULT_POLL_INTERVAL_MS = 5000

// Module-level so timers and in-flight work are never made reactive.
const inflight = new Map()
const polls = new Map()

function normalizeBlog (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function readerKeyId (blog, account) {
  return normalizeBlog(blog) + '\u0000' + normalizeAccountName(account)
}

function postKey (blog, permlink) {
  return normalizeBlog(blog) + ':' + String(permlink || '').trim().toLowerCase()
}

function idleState () {
  return {
    status: 'idle',
    plaintext: '',
    period: '',
    reader: null,
    expires: '',
    code: '',
    message: '',
    error: '',
    bulletinAt: 0
  }
}

function stopPoll (key) {
  const handle = polls.get(key)
  if (!handle) return
  handle.cancelled = true
  if (handle.timer) clearTimeout(handle.timer)
  polls.delete(key)
}

function visible () {
  return typeof document === 'undefined' || !document.hidden
}

function offline () {
  try {
    return typeof navigator !== 'undefined' && navigator.onLine === false
  } catch {
    return false
  }
}

function waitForVisible () {
  if (visible()) return Promise.resolve()
  return new Promise(resolve => {
    const handler = () => {
      if (!visible()) return
      document.removeEventListener('visibilitychange', handler)
      resolve()
    }
    document.addEventListener('visibilitychange', handler)
  })
}

export const useVaultStore = defineStore('vault', {
  state: () => ({
    readerKeys: {},
    posts: {},
    unlockInFlight: {}
  }),

  actions: {
    async ensureReaderKey (blog, options = {}) {
      const name = normalizeBlog(blog)
      if (!name) throw new Error('A blog account is required for a reader key.')
      const account = normalizeAccountName(options && options.account)
      const id = readerKeyId(name, account)
      const existing = this.readerKeys[id] || await getReaderKey(name, account)
      if (existing) {
        this.readerKeys[id] = existing
        return existing
      }
      const record = await ensureStoredReaderKey(name, options)
      this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return record
    },

    async readerKey (blog, account = '') {
      const name = normalizeBlog(blog)
      if (!name) return null
      const id = readerKeyId(name, account)
      if (this.readerKeys[id]) return this.readerKeys[id]
      const record = await getReaderKey(name, account)
      if (record) this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return record
    },

    async listReaderKeys () {
      const records = await listReaderKeys()
      for (const record of records) {
        this.readerKeys[readerKeyId(record.blog, record.account)] = record
      }
      return records
    },

    async forgetReaderKey (blog, account = '') {
      const name = normalizeBlog(blog)
      delete this.readerKeys[readerKeyId(name, account)]
      return forgetStoredReaderKey(name, account)
    },

    async unlockReaderKeyPasskey (blog, options = {}) {
      const name = normalizeBlog(blog)
      const record = await unlockStoredReaderKeyWithPasskey(name, options)
      this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return record
    },

    lockReaderKey (blog, account = '') {
      const name = normalizeBlog(blog)
      const wanted = normalizeAccountName(account)
      const locked = lockStoredReaderKey(name, wanted)
      if (wanted) {
        delete this.readerKeys[readerKeyId(name, wanted)]
      } else {
        const prefix = name + '\u0000'
        for (const id of Object.keys(this.readerKeys)) {
          if (id.startsWith(prefix)) delete this.readerKeys[id]
        }
      }
      return locked
    },

    isReaderKeyUnlocked (blog, account = '') {
      return isStoredReaderKeyUnlocked(normalizeBlog(blog), account)
    },

    async enrollReaderKeyPasskey (blog, options = {}) {
      const name = normalizeBlog(blog)
      const result = await enrollStoredReaderKeyPasskey(name, options)
      const record = result.record
      this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return result
    },

    async removeReaderKeyPasskey (blog, credentialId, options = {}) {
      const name = normalizeBlog(blog)
      const result = await removeStoredReaderKeyPasskey(name, credentialId, options)
      const record = result.record
      this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return result
    },

    exportRecovery (blog, passphrase, options = {}) {
      return exportReaderKeyRecovery(normalizeBlog(blog), passphrase, options)
    },

    async importRecovery (blog, text, passphrase) {
      const name = normalizeBlog(blog)
      const record = await importReaderKeyRecovery(name, text, passphrase)
      this.readerKeys[readerKeyId(record.blog, record.account)] = record
      return record
    },

    postState (blog, permlink) {
      return this.posts[postKey(blog, permlink)] || idleState()
    },

    setPostState (key, patch) {
      const current = this.posts[key] || idleState()
      this.posts[key] = { ...current, ...patch }
      return this.posts[key]
    },

    /**
     * Try to unlock a premium post with an existing reader key.
     *
     * Never creates a key. A missing key, bulletin or grant leaves a paywall
     * state; a payment-pending state starts the visibility-aware two-minute
     * poll unless `poll: false` is passed.
     */
    async unlockPost ({
      blog,
      author = '',
      permlink,
      metadata,
      settings = {},
      force = false,
      poll = true,
      readerAccount = '',
      device = false,
      timeoutMs = DEFAULT_POLL_TIMEOUT_MS,
      intervalMs = DEFAULT_POLL_INTERVAL_MS
    } = {}) {
      const name = normalizeBlog(blog)
      const key = postKey(name, permlink)
      if (!name || !permlink) {
        return { ok: false, code: 'bulletin', message: vaultStatusMessage('bulletin') }
      }

      if (inflight.has(key)) return inflight.get(key)

      const current = this.posts[key]
      if (!force && current && current.status === 'unlocked' && current.plaintext) {
        return { ok: true, plaintext: current.plaintext, period: current.period, expires: current.expires, reader: current.reader }
      }

      const task = (async () => {
        this.unlockInFlight[key] = true
        const priorStatus = this.posts[key] && this.posts[key].status
        if (!force) stopPoll(key)
        // Background polls keep the visible "waiting" state instead of flashing
        // back to "checking" every few seconds.
        if (poll || !['payment-pending', 'device-pending'].includes(priorStatus)) {
          this.setPostState(key, {
            status: 'checking',
            code: '',
            message: '',
            error: ''
          })
        }

        try {
          const record = await getReaderKey(name, readerAccount)
          if (!record) {
            const state = this.setPostState(key, {
              status: 'no-key',
              code: 'no-key',
              message: vaultStatusMessage('no-key')
            })
            return { ok: false, ...state }
          }
          this.readerKeys[readerKeyId(record.blog, record.account)] = record
          if (record.passkey && !record.privateKey) {
            const state = this.setPostState(key, {
              status: 'reader-locked',
              code: 'reader-locked',
              message: vaultStatusMessage('reader-locked'),
              error: '',
              bulletinAt: 0
            })
            return { ok: false, ...state }
          }

          const resolved = await resolveBulletin({ blog: name, settings, force, allowRelay: true })
          if (!resolved || !resolved.bulletin) {
            if (offline()) {
              const state = this.setPostState(key, {
                status: 'error',
                code: 'offline',
                message: vaultStatusMessage('offline'),
                error: 'offline',
                bulletinAt: 0
              })
              return { ok: false, ...state }
            }
            const code = device ? 'device-pending' : 'payment-pending'
            const state = this.setPostState(key, {
              status: code,
              code,
              message: vaultStatusMessage(code),
              bulletinAt: 0
            })
            if (poll) this.startPoll({ blog: name, author, permlink, metadata, settings, readerAccount, device, timeoutMs, intervalMs })
            return { ok: false, ...state }
          }

          const verified = await verifyBulletin({ bulletin: resolved.bulletin, allowDelegation: true })
          if (!verified.ok) {
            const code = offline()
              ? 'offline'
              : verified.reason === 'delegation-unsupported'
                  ? 'unsupported'
                  : (verified.reason === 'signature' ? 'signature' : 'bulletin')
            const state = this.setPostState(key, {
              status: 'error',
              code,
              message: vaultStatusMessage(code),
              error: verified.reason || 'verification-failed',
              bulletinAt: Date.now()
            })
            return { ok: false, ...state }
          }

          const mergedBulletin = await loadBulletinEntries({
            bulletin: resolved.bulletin,
            readerRkt: record.rkt
          })
          if (!mergedBulletin) {
            const state = this.setPostState(key, {
              status: 'error',
              code: 'tampered',
              message: vaultStatusMessage('tampered'),
              error: 'bulletin-parts'
            })
            return { ok: false, ...state }
          }

          const sectionTiers = Array.isArray(metadata && metadata.sections)
            ? [...new Set(metadata.sections.map(section => String(section && section.tier || 'member').trim() || 'member'))]
            : []
          if (sectionTiers.length) {
            const entriesByTier = new Map()
            for (const tier of sectionTiers) {
              entriesByTier.set(tier, await findGrantEntry({
                bulletin: mergedBulletin,
                readerPublicKey: record.publicKeyB64,
                tier
              }))
            }
            const available = [...entriesByTier.entries()].filter(([, entry]) => Boolean(entry))
            if (!available.length) {
              const code = device ? 'device-pending' : 'payment-pending'
              const state = this.setPostState(key, {
                status: code,
                code,
                message: vaultStatusMessage(code),
                bulletinAt: Date.now()
              })
              if (poll) this.startPoll({ blog: name, author, permlink, metadata, settings, readerAccount, device, timeoutMs, intervalMs })
              return { ok: false, ...state }
            }
            this.setPostState(key, { status: 'unlocking', code: '', message: 'Unlocking…' })
            const result = await unlockSectionsWithGrants({
              bulletin: mergedBulletin,
              entriesByTier: new Map(available),
              readerKey: {
                privateKey: record.privateKey,
                publicKeyB64: record.publicKeyB64
              },
              metadata,
              blog: name,
              permlink,
              loadSectionParts: section => loadVaultParts({ blog: name, metadata: section }),
              now: Date.now()
            })
            if (!result.ok) {
              const status = result.code === 'expired' ? 'expired' : 'error'
              return {
                ok: false,
                ...this.setPostState(key, {
                  status,
                  code: result.code,
                  message: result.message || vaultStatusMessage(result.code),
                  error: result.code,
                  bulletinAt: Date.now()
                })
              }
            }
            const account = String(readerAccount || '').trim().replace(/^@/, '')
            const lockedTiers = [...new Set(result.sections.filter(section => section.locked).map(section => section.tier))]
            const state = this.setPostState(key, {
              status: 'unlocked',
              plaintext: (result.sections.find(section => !section.locked) || {}).plaintext || '',
              sections: result.sections,
              lockedTiers,
              period: result.period,
              reader: {
                ...result.reader,
                account,
                label: account ? 'Licensed to @' + account + ' · ' + result.period : ''
              },
              expires: result.expires,
              code: '',
              message: lockedTiers.length ? 'Some sections need a higher membership level.' : vaultStatusMessage('unlocked'),
              error: '',
              bulletinAt: Date.now()
            })
            stopPoll(key)
            return { ok: true, ...state }
          }

          const entry = await findGrantEntry({
            bulletin: mergedBulletin,
            readerPublicKey: record.publicKeyB64,
            tier: metadata && metadata.tier
          })
          if (!entry) {
            const code = device ? 'device-pending' : 'payment-pending'
            const state = this.setPostState(key, {
              status: code,
              code,
              message: vaultStatusMessage(code),
              bulletinAt: Date.now()
            })
            if (poll) this.startPoll({ blog: name, author, permlink, metadata, settings, readerAccount, device, timeoutMs, intervalMs })
            return { ok: false, ...state }
          }

          this.setPostState(key, {
            status: 'unlocking',
            code: '',
            message: 'Unlocking…'
          })

          let companionParts = null
          if (metadata && Array.isArray(metadata.parts) && metadata.parts.length) {
            companionParts = await loadVaultParts({ blog: name, metadata })
            if (!companionParts) {
              const state = this.setPostState(key, {
                status: 'error',
                code: 'tampered',
                message: vaultStatusMessage('tampered'),
                error: 'missing-parts'
              })
              return { ok: false, ...state }
            }
          }

          const result = await unlockWithGrant({
            bulletin: mergedBulletin,
            entry,
            readerKey: {
              privateKey: record.privateKey,
              publicKeyB64: record.publicKeyB64
            },
            metadata,
            parts: companionParts,
            blog: name,
            permlink,
            now: Date.now()
          })

          if (!result.ok) {
            const pending = device ? 'device-pending' : 'payment-pending'
            const status = result.code === 'expired'
              ? 'expired'
              : (result.code === 'wrong-key' || result.code === 'tampered' || result.code === 'unsupported')
                  ? 'error'
                  : pending
            const state = this.setPostState(key, {
              status,
              code: result.code,
              message: result.message || vaultStatusMessage(result.code),
              error: result.code,
              bulletinAt: Date.now()
            })
            if (status === pending && poll) {
              this.startPoll({ blog: name, author, permlink, metadata, settings, readerAccount, device, timeoutMs, intervalMs })
            }
            return { ok: false, ...state }
          }

          const account = String(readerAccount || '').trim().replace(/^@/, '')
          const state = this.setPostState(key, {
            status: 'unlocked',
            plaintext: result.plaintext,
            period: result.period,
            reader: {
              ...result.reader,
              account,
              label: account ? 'Licensed to @' + account + ' · ' + result.period : ''
            },
            expires: result.expires,
            code: '',
            message: vaultStatusMessage('unlocked'),
            error: '',
            bulletinAt: Date.now()
          })
          stopPoll(key)
          return { ok: true, ...state }
        } catch (error) {
          const state = this.setPostState(key, {
            status: 'error',
            code: 'bulletin',
            message: vaultStatusMessage('bulletin'),
            error: error && error.message ? error.message : 'unlock-failed'
          })
          return { ok: false, ...state }
        } finally {
          this.unlockInFlight[key] = false
          inflight.delete(key)
        }
      })()

      inflight.set(key, task)
      return task
    },

    /** Same as unlock, but refresh the bulletin first. */
    restoreAccess (options = {}) {
      return this.unlockPost({ ...options, force: true })
    },

    /**
     * Decrypt a post with the creator's unlocked vault for an owner preview.
     *
     * This is not a reader grant: no reader key, bulletin or payment is
     * involved. It exists so the blog owner can verify their own post without
     * subscribing to themselves or opening the composer.
     */
    async unlockAsOwner ({ blog, permlink, metadata, vault } = {}) {
      const name = normalizeBlog(blog)
      const key = postKey(name, permlink)
      if (!name || !permlink || !metadata || !vault) {
        return { ok: false, ...this.setPostState(key, { status: 'owner-error', code: 'no-key', message: 'This vault cannot preview this post.' }) }
      }
      this.setPostState(key, { status: 'checking', code: '', message: '', error: '' })
      const result = await decryptVaultForEditStatus({
        account: name,
        permlink,
        metadata: { banksia_vault: metadata },
        vault,
        loadParts: loadVaultParts
      })
      if (!result.ok) {
        const message = result.code === 'no-key'
          ? 'This vault has no content key for this post. Import the vault that was active when you published it, or edit the post and replace the section.'
          : 'This vault cannot decrypt this post. Use the vault that was active when you published it, or edit the post and replace the section.'
        const state = this.setPostState(key, {
          status: 'owner-error',
          code: result.code || 'decrypt',
          message,
          error: result.code || 'decrypt'
        })
        return { ok: false, ...state }
      }
      const state = this.setPostState(key, {
        status: 'unlocked',
        plaintext: result.plaintext,
        sections: Array.isArray(result.sections) ? result.sections : null,
        period: metadata.kid || (result.sections && result.sections[0] && result.sections[0].kid) || '',
        expires: '',
        reader: { account: name, label: 'Owner preview' },
        code: '',
        message: 'Owner preview.',
        error: ''
      })
      return { ok: true, ...state }
    },

    startPoll ({ blog, author, permlink, metadata, settings, readerAccount, device = false, timeoutMs, intervalMs }) {
      const key = postKey(blog, permlink)
      stopPoll(key)
      const handle = { cancelled: false, timer: null }
      polls.set(key, handle)
      const deadline = Date.now() + Math.max(0, Number(timeoutMs) || DEFAULT_POLL_TIMEOUT_MS)
      const wait = Math.max(0, Number(intervalMs) || DEFAULT_POLL_INTERVAL_MS)

      const tick = async () => {
        if (handle.cancelled) return
        if (Date.now() > deadline) {
          stopPoll(key)
          const state = this.posts[key]
          if (state && (state.status === 'payment-pending' || state.status === 'device-pending')) {
            this.setPostState(key, {
              message: device
                ? 'This device is registered, but no grant has arrived yet. Ask the creator to issue access, then check again.'
                : 'No active grant was found for this device. Use "Use this device" to register it, or ask the creator to issue access.'
            })
          }
          return
        }
        const state = this.posts[key]
        if (!state || ['unlocked', 'expired', 'error', 'no-key'].includes(state.status)) {
          stopPoll(key)
          return
        }
        await waitForVisible()
        if (handle.cancelled) return
        await this.unlockPost({
          blog,
          author,
          permlink,
          metadata,
          settings,
          force: true,
          poll: false,
          readerAccount,
          device
        }).catch(() => {})
        if (handle.cancelled) return
        const next = this.posts[key]
        if (!next || ['unlocked', 'expired', 'error', 'no-key'].includes(next.status)) {
          stopPoll(key)
          return
        }
        if (Date.now() + wait > deadline) {
          stopPoll(key)
          return
        }
        handle.timer = setTimeout(tick, wait)
      }

      handle.timer = setTimeout(tick, wait)
      return handle
    },

    /** Poll for a grant after payment, stopping on unmount or lock. */
    pollForGrant (options = {}) {
      return this.startPoll({
        timeoutMs: DEFAULT_POLL_TIMEOUT_MS,
        intervalMs: DEFAULT_POLL_INTERVAL_MS,
        ...options
      })
    },

    lockPost (blog, permlink) {
      const key = postKey(blog, permlink)
      stopPoll(key)
      delete this.posts[key]
    },

    lockAll () {
      for (const key of polls.keys()) stopPoll(key)
      this.posts = {}
    }
  }
})
