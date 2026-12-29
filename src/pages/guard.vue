<template>
  <q-page class="guard-page">
    <div class="guard-shell">
      <header class="guard-head">
        <div class="guard-eyebrow">Security · this device</div>
        <h1 class="guard-title">Banksia Guard</h1>
        <p class="guard-lede">
          A local signing firewall for @{{ account || 'your account' }}. Caps, allowlists, quiet hours and
          panic lock are evaluated on this device before anything reaches a signer. Policies never leave
          this browser and never contain keys. It cannot stop signing in another wallet or app.
        </p>
      </header>

      <q-card v-if="!account" flat bordered class="guard-state">
        <q-icon name="shield" size="1.8em" color="primary" aria-hidden="true" />
        <p>Sign in to configure Banksia Guard for your account.</p>
        <q-btn no-caps color="primary" label="Sign in" @click="openLogin" />
      </q-card>

      <template v-else>
        <q-banner v-if="policy.panicLocked" class="guard-banner guard-banner--danger" role="alert" rounded>
          <template #avatar><q-icon name="lock" color="negative" aria-hidden="true" /></template>
          Panic lock is active for @{{ account }}. All signing on this device is blocked until you release it.
        </q-banner>
        <q-banner v-else-if="!policy.enabled" class="guard-banner" role="status" rounded>
          <template #avatar><q-icon name="shield" color="grey-7" aria-hidden="true" /></template>
          Banksia Guard is off. Queued actions sign without caps, allowlist, quiet hours or confirmation.
        </q-banner>
        <q-banner v-if="saveError" class="guard-banner guard-banner--danger" role="alert" rounded>
          <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
          {{ saveError }}
        </q-banner>
        <section class="guard-section" aria-labelledby="guard-status-title">
          <div class="guard-section__head">
            <div>
              <h2 id="guard-status-title" class="guard-section__title">Status</h2>
              <p class="guard-section__hint">Guard state and the emergency signing stop for @{{ account }}. Panic lock works even while the firewall is off.</p>
            </div>
            <div class="guard-status-badges">
              <q-badge :color="policy.enabled ? 'positive' : 'grey-7'" :label="policy.enabled ? 'Guard on' : 'Guard off'" />
              <q-badge v-if="policy.panicLocked" color="negative" label="Panic lock active" />
            </div>
          </div>

          <div class="guard-card">
            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Enable signing firewall</span>
                <span class="guard-row__hint">When off, queued actions are signed without policy checks. Panic lock still applies.</span>
              </div>
              <q-toggle
                :model-value="policy.enabled"
                color="primary"
                aria-label="Enable Banksia Guard signing firewall"
                @update:model-value="value => setFlag('enabled', value)"
              />
            </div>
            <q-separator spaced />
            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Panic lock</span>
                <span class="guard-row__hint">Blocks all signing for this account on this device until released. Local only — release requires no key.</span>
              </div>
              <q-toggle
                :model-value="policy.panicLocked"
                color="negative"
                aria-label="Panic lock blocks all signing for this account"
                @update:model-value="value => togglePanicLock(value)"
              />
            </div>
          </div>
        </section>

        <section class="guard-section" aria-labelledby="guard-limits-title">
          <div class="guard-section__head">
            <div>
              <h2 id="guard-limits-title" class="guard-section__title">Spending limits</h2>
              <p class="guard-section__hint">Leave blank for no limit. Zero blocks all spending of that asset. Values apply to the combined amount of a single action or batch.</p>
            </div>
          </div>

          <div class="guard-card guard-limits">
            <div class="guard-limit-group">
              <h3 class="guard-limit-group__title">Per operation</h3>
              <div class="guard-limit-grid">
                <q-input
                  :model-value="policy.maxPerOp.HIVE ?? ''"
                  type="number"
                  min="0"
                  step="any"
                  dense
                  outlined
                  label="Max HIVE per operation"
                  inputmode="decimal"
                  @update:model-value="value => setCap('maxPerOp', 'HIVE', value)"
                />
                <q-input
                  :model-value="policy.maxPerOp.HBD ?? ''"
                  type="number"
                  min="0"
                  step="any"
                  dense
                  outlined
                  label="Max HBD per operation"
                  inputmode="decimal"
                  @update:model-value="value => setCap('maxPerOp', 'HBD', value)"
                />
              </div>
            </div>
            <div class="guard-limit-group">
              <h3 class="guard-limit-group__title">Daily cap</h3>
              <p class="guard-section__hint">Sums approved and confirmed actions in the last 24 hours on this device, plus the action being reviewed.</p>
              <div class="guard-limit-grid">
                <q-input
                  :model-value="policy.dailyCap.HIVE ?? ''"
                  type="number"
                  min="0"
                  step="any"
                  dense
                  outlined
                  label="Max HIVE per 24 hours"
                  inputmode="decimal"
                  @update:model-value="value => setCap('dailyCap', 'HIVE', value)"
                />
                <q-input
                  :model-value="policy.dailyCap.HBD ?? ''"
                  type="number"
                  min="0"
                  step="any"
                  dense
                  outlined
                  label="Max HBD per 24 hours"
                  inputmode="decimal"
                  @update:model-value="value => setCap('dailyCap', 'HBD', value)"
                />
              </div>
            </div>
          </div>
        </section>

        <section class="guard-section" aria-labelledby="guard-recipients-title">
          <div class="guard-section__head">
            <div>
              <h2 id="guard-recipients-title" class="guard-section__title">Recipients &amp; authority</h2>
              <p class="guard-section__hint">Allowlisted recipients sign without extra review. Hold-new requires typed confirmation for anyone else.</p>
            </div>
          </div>

          <div class="guard-card">
            <div class="guard-allowlist">
              <form class="guard-allowlist__form" @submit.prevent="addRecipient">
                <q-input
                  v-model.trim="allowInput"
                  dense
                  outlined
                  label="Add recipient account"
                  placeholder="username"
                  class="guard-allowlist__input"
                >
                  <template #prepend><span class="guard-at">@</span></template>
                </q-input>
                <q-btn
                  no-caps
                  outline
                  color="primary"
                  icon="add"
                  label="Add"
                  type="submit"
                />
              </form>

              <p v-if="!policy.recipientAllowlist.length" class="guard-empty">
                No allowlisted recipients yet. Every new recipient is held for confirmation while Hold-new is on.
              </p>
              <ul v-else class="guard-allowlist__list" aria-label="Allowlisted recipients">
                <li v-for="recipient in policy.recipientAllowlist" :key="recipient" class="guard-allowlist__item">
                  <span>@{{ recipient }}</span>
                  <q-btn
                    flat
                    dense
                    round
                    size="sm"
                    icon="close"
                    :aria-label="'Remove @' + recipient + ' from the allowlist'"
                    @click="removeRecipient(recipient)"
                  />
                </li>
              </ul>
            </div>

            <q-separator spaced />

            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Hold new recipients</span>
                <span class="guard-row__hint">Require explicit typed confirmation when a transfer recipient is not in the allowlist.</span>
              </div>
              <q-toggle
                :model-value="policy.holdNewRecipients"
                color="primary"
                aria-label="Hold new recipients for confirmation"
                @update:model-value="value => setFlag('holdNewRecipients', value)"
              />
            </div>

            <q-separator spaced />

            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Block authority changes</span>
                <span class="guard-row__hint">Blocks owner, active and posting-key changes through account updates.</span>
              </div>
              <q-toggle
                :model-value="policy.blockAuthorityChanges"
                color="primary"
                aria-label="Block authority changes"
                @update:model-value="value => setFlag('blockAuthorityChanges', value)"
              />
            </div>

            <q-separator spaced />

            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Block owner changes</span>
                <span class="guard-row__hint">Blocks owner changes even when other authority updates are allowed.</span>
              </div>
              <q-toggle
                :model-value="policy.blockOwnerChanges"
                color="primary"
                aria-label="Block owner authority changes"
                @update:model-value="value => setFlag('blockOwnerChanges', value)"
              />
            </div>
          </div>
        </section>

        <section class="guard-section" aria-labelledby="guard-hours-title">
          <div class="guard-section__head">
            <div>
              <h2 id="guard-hours-title" class="guard-section__title">Quiet hours &amp; confirmation</h2>
              <p class="guard-section__hint">Quiet hours block signing during a local-time window. Times use the device clock unless an offset is set.</p>
            </div>
          </div>

          <div class="guard-card">
            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Enable quiet hours</span>
                <span class="guard-row__hint">Blocks all signing in the configured window, including batches.</span>
              </div>
              <q-toggle
                :model-value="policy.quietHours.enabled"
                color="primary"
                aria-label="Enable quiet hours"
                @update:model-value="value => setQuiet('enabled', value)"
              />
            </div>

            <div class="guard-quiet-grid">
              <q-input
                :model-value="policy.quietHours.start"
                type="time"
                dense
                outlined
                label="Start"
                :disable="!policy.quietHours.enabled"
                @update:model-value="value => setQuiet('start', value)"
              />
              <q-input
                :model-value="policy.quietHours.end"
                type="time"
                dense
                outlined
                label="End"
                :disable="!policy.quietHours.enabled"
                @update:model-value="value => setQuiet('end', value)"
              />
              <q-input
                :model-value="policy.quietHours.timezoneOffsetMinutes ?? ''"
                type="number"
                step="15"
                min="-840"
                max="840"
                dense
                outlined
                label="UTC offset minutes (optional)"
                placeholder="Local"
                :disable="!policy.quietHours.enabled"
                @update:model-value="value => setQuietOffset(value)"
              />
            </div>

            <p v-if="quietHoursAlwaysOn" class="guard-warning" role="alert">
              Start and end are the same, so quiet hours block all signing on this device.
            </p>

            <q-separator spaced />

            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Require typed confirmation</span>
                <span class="guard-row__hint">Every signing action needs the confirmation phrase typed into a dialog on this device.</span>
              </div>
              <q-toggle
                :model-value="policy.requireTypedConfirmation"
                color="primary"
                aria-label="Require typed confirmation for every signing action"
                @update:model-value="value => setFlag('requireTypedConfirmation', value)"
              />
            </div>

            <q-separator spaced />

            <div class="guard-row">
              <div class="guard-row__copy">
                <span class="guard-row__label">Require passkey approval</span>
                <span class="guard-row__hint">Each signing action needs a digest-bound passkey approval for the exact account, key role, operations and origin before a signer is called. Auto-send stays paused.</span>
              </div>
              <q-toggle
                :model-value="policy.requirePasskeyApproval"
                color="primary"
                aria-label="Require a digest-bound passkey approval before signing"
                @update:model-value="value => setFlag('requirePasskeyApproval', value)"
              />
            </div>
          </div>
        </section>

        <section class="guard-section" aria-labelledby="guard-audit-title">
          <div class="guard-section__head">
            <div>
              <h2 id="guard-audit-title" class="guard-section__title">Audit ledger</h2>
              <p class="guard-section__hint">Local record of guard decisions for @{{ account }}. Keeps the newest 500 entries and preserves recent counted decisions for the 24-hour cap calculation. No keys or secrets are stored.</p>
            </div>
            <q-btn
              flat
              dense
              no-caps
              icon="refresh"
              label="Refresh"
              aria-label="Refresh audit ledger"
              @click="refreshState"
            />
          </div>

          <div class="guard-audit-wrap">
            <table class="guard-audit">
              <caption>Banksia Guard signing decisions for @{{ account }}</caption>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action</th>
                  <th scope="col">Key</th>
                  <th scope="col">Decision</th>
                  <th scope="col">Amounts</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="!audit.length">
                  <td colspan="6" class="guard-audit__empty">No signing decisions recorded yet.</td>
                </tr>
                <tr v-for="entry in audit" :key="entry.id">
                  <td class="guard-audit__time">{{ formatTime(entry.timestamp) }}</td>
                  <td>{{ entry.summary || '—' }}</td>
                  <td>{{ entry.keyType || '—' }}</td>
                  <td><span class="guard-decision" :class="decisionClass(entry.decision)">{{ decisionLabel(entry.decision) }}</span></td>
                  <td>{{ formatAggregate(entry.aggregate) }}</td>
                  <td>{{ auditDetails(entry) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </q-page>
</template>

<script>
import {
  listGuardAudit,
  loadGuardState,
  normalizeGuardPolicy,
  saveGuardState,
  setPanicLock
} from 'src/services/security/signingGuard'
import { setPageMeta } from 'src/utils/pageMeta'

const RECIPIENT_RE = /^[a-z0-9][a-z0-9.-]{0,31}$/

export default {
  name: 'GuardPage',

  data () {
    return {
      policy: normalizeGuardPolicy({}),
      audit: [],
      allowInput: '',
      saveError: ''
    }
  },

  computed: {
    account () {
      return String(this.$hiveStore?.user?.username || '').trim().toLowerCase()
    },
    quietHoursAlwaysOn () {
      return this.policy.quietHours.enabled === true &&
        this.policy.quietHours.start === this.policy.quietHours.end
    }
  },

  mounted () {
    setPageMeta({
      title: 'Banksia Guard — local signing firewall',
      description: 'Local signing firewall for Hive accounts: caps, allowlists, quiet hours, panic lock, passkey approval and an audit ledger stored only in this browser.',
      url: '/guard'
    })
  },

  watch: {
    account: {
      immediate: true,
      handler () {
        this.loadState()
      }
    }
  },

  methods: {
    loadState () {
      const state = loadGuardState()
      this.policy = normalizeGuardPolicy(this.account ? state.policies[this.account] : {})
      this.audit = this.account ? listGuardAudit(this.account) : []
    },

    persist () {
      if (!this.account) return
      try {
        const state = loadGuardState()
        state.policies[this.account] = normalizeGuardPolicy(this.policy)
        const saved = saveGuardState({ ...state, updatedAt: Date.now() })
        this.policy = normalizeGuardPolicy(saved.policies[this.account])
        this.saveError = ''
      } catch (error) {
        this.saveError = error?.message || 'Could not save Banksia Guard settings on this device.'
        this.notify(this.saveError, 'negative')
        this.loadState()
      }
    },

    refreshState () {
      this.loadState()
      this.notify('Audit ledger refreshed.')
    },

    openLogin () {
      window.dispatchEvent(new CustomEvent('banksia:open-login'))
    },

    notify (message, color = 'primary') {
      this.$q?.notify?.({
        message,
        color,
        position: 'top',
        timeout: 3000
      })
    },

    setFlag (key, value) {
      this.policy = { ...this.policy, [key]: value === true }
      this.persist()
    },

    setCap (kind, asset, value) {
      const text = String(value ?? '').trim()
      if (!text) {
        this.policy = {
          ...this.policy,
          [kind]: { ...this.policy[kind], [asset]: null }
        }
        this.persist()
        return
      }
      const number = Number(text)
      if (!Number.isFinite(number) || number < 0) {
        this.notify('Enter zero or a positive number. Leave blank for no limit.', 'orange')
        this.loadState()
        return
      }
      this.policy = {
        ...this.policy,
        [kind]: { ...this.policy[kind], [asset]: number }
      }
      this.persist()
    },

    setQuiet (key, value) {
      this.policy = {
        ...this.policy,
        quietHours: { ...this.policy.quietHours, [key]: value === true ? true : value }
      }
      this.persist()
    },

    setQuietOffset (value) {
      const number = value === '' || value === null || value === undefined ? null : Number(value)
      const offset = value === '' || value === null || value === undefined || !Number.isFinite(number)
        ? null
        : Math.max(-840, Math.min(840, Math.round(number)))
      this.policy = {
        ...this.policy,
        quietHours: { ...this.policy.quietHours, timezoneOffsetMinutes: offset }
      }
      this.persist()
    },

    addRecipient () {
      const name = String(this.allowInput || '').trim().toLowerCase()
      if (!RECIPIENT_RE.test(name)) {
        this.notify('Enter a valid Hive account name to allowlist.', 'orange')
        return
      }
      if (this.policy.recipientAllowlist.includes(name)) {
        this.allowInput = ''
        return
      }
      this.policy = {
        ...this.policy,
        recipientAllowlist: [...this.policy.recipientAllowlist, name]
      }
      this.allowInput = ''
      this.persist()
    },

    removeRecipient (name) {
      this.policy = {
        ...this.policy,
        recipientAllowlist: this.policy.recipientAllowlist.filter(item => item !== name)
      }
      this.persist()
    },

    confirmPanicLock (account) {
      return new Promise(resolve => {
        const q = this.$q
        if (!q || typeof q.dialog !== 'function') {
          resolve(false)
          return
        }
        q.dialog({
          title: 'Activate panic lock?',
          message: `All signing for @${account} on this device will be blocked until you release the lock. Your saved policies and audit ledger stay intact.`,
          persistent: true,
          ok: { label: 'Activate panic lock', color: 'negative', noCaps: true },
          cancel: { label: 'Cancel', flat: true, noCaps: true }
        }).onOk(() => resolve(true)).onCancel(() => resolve(false))
      })
    },

    async togglePanicLock (value) {
      const account = this.account
      if (!account) return
      const locked = value === true
      if (locked && !(await this.confirmPanicLock(account))) {
        this.loadState()
        return
      }
      if (account !== this.account) return
      try {
        setPanicLock(account, locked)
        this.saveError = ''
      } catch (error) {
        this.notify(error?.message || 'Could not change the panic lock.', 'negative')
        this.loadState()
        return
      }
      this.loadState()
      this.notify(
        locked ? 'Panic lock active — all signing is blocked on this device.' : 'Panic lock released.',
        locked ? 'negative' : 'positive'
      )
    },

    formatTime (timestamp) {
      const value = Number(timestamp)
      if (!Number.isFinite(value)) return '—'
      return new Date(value).toLocaleString()
    },

    formatAggregate (aggregate) {
      if (!aggregate || typeof aggregate !== 'object') return '—'
      const parts = []
      if (Number(aggregate.HIVE) > 0) parts.push(`${aggregate.HIVE} HIVE`)
      if (Number(aggregate.HBD) > 0) parts.push(`${aggregate.HBD} HBD`)
      return parts.length ? parts.join(' · ') : '—'
    },

    auditDetails (entry) {
      const parts = [...(entry.reasons || [])]
      if (entry.warnings?.length) parts.push('Warnings: ' + entry.warnings.join(' '))
      return parts.length ? parts.join(' ') : '—'
    },

    decisionLabel (decision) {
      const labels = {
        allowed: 'Allowed',
        confirmed: 'Confirmed',
        approved: 'Passkey approved',
        blocked: 'Blocked',
        cancelled: 'Cancelled',
        'review-required': 'Review required'
      }
      return labels[decision] || decision
    },

    decisionClass (decision) {
      if (decision === 'allowed' || decision === 'confirmed' || decision === 'approved') return 'guard-decision--ok'
      if (decision === 'blocked' || decision === 'cancelled') return 'guard-decision--blocked'
      return 'guard-decision--review'
    }
  }
}
</script>

<style scoped>
.guard-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.guard-shell {
  width: 100%;
  max-width: 1060px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.guard-head {
  margin-bottom: var(--space-5);
}

.guard-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.guard-title {
  margin: 0.35rem 0 0.4rem;
  color: var(--c-text);
  font-size: clamp(1.7rem, 3.4vw, 2.3rem);
  font-weight: 650;
  letter-spacing: -0.025em;
}

.guard-lede {
  max-width: 72ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.guard-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  padding: var(--space-5);
  color: var(--c-text-muted);
  text-align: center;
}

.guard-state p {
  margin: 0;
}

.guard-banner {
  margin-bottom: var(--space-4);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.guard-banner--danger {
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  background: color-mix(in srgb, var(--c-negative) 8%, transparent);
}

.guard-warning {
  margin: var(--space-3) 0 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.guard-section {
  margin-top: var(--space-5);
}

.guard-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-2);
}

.guard-section__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
}

.guard-section__hint {
  margin: 0.25rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.guard-status-badges {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.guard-card {
  padding: var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: 12px;
  background: var(--c-surface-1);
}

.guard-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
}

.guard-row__copy {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.guard-row__label {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.guard-row__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.guard-limits {
  display: grid;
  gap: var(--space-4);
}

.guard-limit-group__title {
  margin: 0 0 0.5rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.guard-limit-grid,
.guard-quiet-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: var(--space-3);
}

.guard-quiet-grid {
  margin-top: var(--space-4);
}

.guard-allowlist__form {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.guard-allowlist__input {
  flex: 1;
  min-width: 0;
}

.guard-at {
  color: var(--c-text-subtle);
}

.guard-allowlist__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.guard-allowlist__item {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  padding: 0.1rem 0.2rem 0.1rem 0.65rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.guard-empty {
  margin: var(--space-3) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.guard-audit-wrap {
  overflow-x: auto;
  border: 1px solid var(--c-border-subtle);
  border-radius: 12px;
  background: var(--c-surface-1);
}

.guard-audit {
  width: 100%;
  min-width: 720px;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.guard-audit caption {
  padding: 0.65rem var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-align: left;
}

.guard-audit th,
.guard-audit td {
  padding: 0.55rem var(--space-3);
  border-top: 1px solid var(--c-border-subtle);
  text-align: left;
  vertical-align: top;
}

.guard-audit th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.guard-audit td {
  color: var(--c-text-soft);
  overflow-wrap: anywhere;
}

.guard-audit__time {
  color: var(--c-text-subtle);
  white-space: nowrap;
}

.guard-audit__empty {
  padding: var(--space-4);
  color: var(--c-text-subtle);
  text-align: center;
}

.guard-decision {
  display: inline-block;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.guard-decision--ok {
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
}

.guard-decision--blocked {
  color: var(--c-negative);
  background: color-mix(in srgb, var(--c-negative) 14%, transparent);
}

.guard-decision--review {
  color: var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
}

@media (max-width: 600px) {
  .guard-shell {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }

  .guard-card {
    padding: var(--space-3);
  }

  .guard-allowlist__form {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
