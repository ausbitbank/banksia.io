<template>
  <q-page class="claim-status-page">
    <div class="claim-status-shell">
      <page-header
        :eyebrow="$t('claimStatus.eyebrow')"
        :title="$t('claimStatus.title')"
        :intro="$t('claimStatus.intro')"
      >
        <template #actions>
          <q-btn no-caps flat color="primary" icon="arrow_back" :label="$t('claimStatus.backToJoin')" to="/join" />
        </template>
      </page-header>

      <q-banner v-if="payloadError" class="claim-status-banner claim-status-banner--error" rounded role="alert">
        <template #avatar><q-icon name="info" color="warning" aria-hidden="true" /></template>
        <strong>{{ $t('claimStatus.unreadableTitle') }}</strong>
        <div class="claim-status-banner__copy">{{ payloadError }} {{ $t('claimStatus.pastePrompt') }}</div>
      </q-banner>

      <template v-if="payload">
        <q-card flat bordered class="claim-status-card">
          <q-card-section>
            <div class="claim-status-summary">
              <div class="claim-status-summary__main">
                <div class="claim-status-eyebrow">{{ $t('claimStatus.claimForNewAccount') }}</div>
                <h2 class="claim-status-username">@{{ payload.u }}</h2>
                <div class="claim-status-meta">
                  <span>{{ $t('claimStatus.keyFingerprint') }} <code>{{ fingerprint || '…' }}</code></span>
                  <span v-if="ageLabel">{{ ageLabel }}</span>
                </div>
              </div>
              <q-badge :color="statusColor" class="claim-status-badge">{{ statusLabel }}</q-badge>
            </div>
          </q-card-section>

          <q-separator />

          <q-card-section aria-live="polite">
            <div v-if="checkError" class="claim-status-result claim-status-result--error" role="alert">
              <q-icon name="cloud_off" size="22px" aria-hidden="true" />
              <div>
                <strong>{{ $t('claimStatus.checkFailedTitle') }}</strong>
                <p>{{ checkError }}</p>
              </div>
            </div>

            <div v-else-if="status === 'created'" class="claim-status-result claim-status-result--ok">
              <q-icon name="check_circle" size="22px" aria-hidden="true" />
              <div>
                <strong>{{ $t('claimStatus.createdTitle') }}</strong>
                <p>{{ $t('claimStatus.createdBody', { account: payload.u }) }}</p>
                <q-btn no-caps outline color="primary" :to="'/@' + payload.u" :label="$t('claimStatus.viewAccount', { account: payload.u })" />
              </div>
            </div>

            <div v-else-if="status === 'mismatch'" class="claim-status-result claim-status-result--bad" role="alert">
              <q-icon name="report" size="22px" aria-hidden="true" />
              <div>
                <strong>{{ $t('claimStatus.mismatchTitle') }}</strong>
                <p>{{ $t('claimStatus.mismatchBody', { account: payload.u }) }}</p>
                <q-btn no-caps outline color="primary" :to="'/@' + payload.u" :label="$t('claimStatus.viewAccount', { account: payload.u })" />
              </div>
            </div>

            <div v-else-if="status === 'waiting'" class="claim-status-result claim-status-result--waiting">
              <q-icon name="schedule" size="22px" aria-hidden="true" />
              <div>
                <strong>{{ $t('claimStatus.waitingTitle') }}</strong>
                <p>{{ $t('claimStatus.waitingBody', { account: payload.u, channel: discordChannel }) }}</p>
              </div>
            </div>

            <div v-else class="claim-status-result claim-status-result--waiting">
              <q-icon name="hourglass_top" size="22px" aria-hidden="true" />
              <div>
                <strong>{{ $t('claimStatus.checkingTitle') }}</strong>
                <p>{{ $t('claimStatus.checkingBody', { account: payload.u }) }}</p>
              </div>
            </div>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="claim-status-actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="refresh"
                :label="$t('claimStatus.checkAgain')"
                :loading="checking"
                :disable="checking"
                @click="checkChain()"
              />
              <q-btn
                no-caps
                outline
                color="primary"
                icon="content_copy"
                :label="$t('claimStatus.copyClaimLink')"
                @click="copyClaimLink()"
              />
              <q-btn no-caps flat color="primary" icon="key" :label="$t('claimStatus.createKeys')" to="/join/keys" />
              <q-btn no-caps flat color="primary" icon="security" :label="$t('claimStatus.recoveryPolicy')" to="/join#recovery" />
            </div>
            <p class="claim-status-note">
              {{ $t('claimStatus.note') }}
            </p>
          </q-card-section>
        </q-card>
      </template>

      <q-card flat bordered class="claim-status-card">
        <q-card-section>
          <div class="claim-status-eyebrow">{{ payload ? $t('claimStatus.checkAnotherLink') : $t('claimStatus.noClaimLoaded') }}</div>
          <h2 class="claim-status-title">{{ payload ? $t('claimStatus.pasteDifferentTitle') : $t('claimStatus.pasteTitle') }}</h2>
          <p class="claim-status-copy">
            {{ $t('claimStatus.linkLooksLike') }} <code>/join/claim-status#claim=…</code> {{ $t('claimStatus.linkOrThe') }}
            <code>/create/claim#claim=…</code> {{ $t('claimStatus.linkFromPage') }}
          </p>
          <q-input
            v-model="pastedLink"
            outlined
            dense
            :label="$t('claimStatus.claimLinkLabel')"
            placeholder="https://banksia.io/join/claim-status#claim=..."
            @keyup.enter="applyPastedLink()"
          />
          <q-banner v-if="pasteError" class="claim-status-banner claim-status-banner--error" rounded role="alert">
            <template #avatar><q-icon name="info" color="warning" aria-hidden="true" /></template>
            {{ pasteError }}
          </q-banner>
          <div class="claim-status-actions claim-status-actions--form">
            <q-btn
              no-caps
              unelevated
              color="primary"
              icon="search"
              :label="$t('claimStatus.checkStatus')"
              :disable="!pastedLink.trim()"
              @click="applyPastedLink()"
            />
            <router-link to="/join/keys">{{ $t('claimStatus.createKeysAndLink') }}</router-link>
            <router-link to="/join#recovery">{{ $t('claimStatus.recoveryPolicy') }}</router-link>
          </div>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { BRAND } from 'src/config/brand'
import {
  authoritiesMatchPayload,
  buildClaimLink,
  claimAgeDays,
  claimFingerprint,
  claimFromLink,
  encodeClaimPayload
} from 'src/services/account/accountClaim'
import PageHeader from 'components/ui/PageHeader.vue'

export default {
  name: 'claimStatusPage',
  components: { PageHeader },
  data () {
    return {
      discordChannel: BRAND.discordAccountCreationChannel || 'account-creation',
      payload: null,
      payloadError: '',
      pastedLink: '',
      pasteError: '',
      fingerprint: '',
      checking: false,
      checkError: '',
      checkToken: 0,
      hasChecked: false,
      accountExists: false,
      keysMatch: false
    }
  },
  computed: {
    ageLabel () {
      if (!this.payload) return ''
      const days = claimAgeDays(this.payload)
      if (days === null) return ''
      if (days < 1) return t('claimStatus.createdToday')
      return t('claimStatus.createdDaysAgo', { count: Math.floor(days) })
    },
    status () {
      if (this.checkError) return 'error'
      if (!this.hasChecked) return 'pending'
      if (this.accountExists) return this.keysMatch ? 'created' : 'mismatch'
      return 'waiting'
    },
    statusLabel () {
      if (this.status === 'created') return t('claimStatus.statusCreated')
      if (this.status === 'mismatch') return t('claimStatus.statusMismatch')
      if (this.status === 'waiting') return t('claimStatus.statusWaiting')
      if (this.status === 'error') return t('claimStatus.statusError')
      return t('claimStatus.statusChecking')
    },
    statusColor () {
      if (this.status === 'created') return 'green'
      if (this.status === 'mismatch' || this.status === 'error') return 'red'
      if (this.status === 'waiting') return 'orange'
      return 'primary'
    }
  },
  mounted () {
    setPageMeta({
      title: t('claimStatus.metaTitle'),
      description: t('claimStatus.metaDescription'),
      url: '/join/claim-status',
      noindex: true
    })
    this.readClaimFromLocation()
    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', this.readClaimFromLocation)
    }
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') {
      window.removeEventListener('hashchange', this.readClaimFromLocation)
    }
  },
  methods: {
    readClaimFromLocation () {
      if (typeof window === 'undefined') return
      try {
        const payload = claimFromLink(window.location.href)
        if (!payload) {
          this.resetPayload()
          return
        }
        this.applyPayload(payload)
      } catch (error) {
        this.resetPayload()
        this.payloadError = error?.message || t('claimStatus.invalidLink')
      }
    },
    resetPayload () {
      this.checkToken += 1
      this.payload = null
      this.payloadError = ''
      this.fingerprint = ''
      this.checking = false
      this.checkError = ''
      this.hasChecked = false
      this.accountExists = false
      this.keysMatch = false
    },
    applyPayload (payload) {
      this.checkToken += 1
      const token = this.checkToken
      this.payload = payload
      this.payloadError = ''
      this.pasteError = ''
      this.fingerprint = ''
      this.checking = false
      this.checkError = ''
      this.hasChecked = false
      this.accountExists = false
      this.keysMatch = false
      this.normalizeAddressBar(payload)
      return claimFingerprint(payload).then(
        fingerprint => {
          if (token !== this.checkToken) return
          this.fingerprint = fingerprint
          this.checkChain()
        },
        () => {
          if (token !== this.checkToken) return
          this.checkChain()
        }
      )
    },
    normalizeAddressBar (payload) {
      if (typeof window === 'undefined' || !window.history?.replaceState) return
      try {
        const url = '/join/claim-status#claim=' + encodeClaimPayload(payload)
        window.history.replaceState(null, '', url)
      } catch {
        // The displayed payload is still valid even if the address bar cannot update.
      }
    },
    applyPastedLink () {
      const raw = String(this.pastedLink || '').trim()
      if (!raw) return
      let payload
      try {
        payload = claimFromLink(raw)
      } catch (error) {
        this.pasteError = error?.message || t('claimStatus.invalidLink')
        return
      }
      if (!payload) {
        this.pasteError = t('claimStatus.notClaimLink')
        return
      }
      this.pasteError = ''
      this.pastedLink = ''
      this.applyPayload(payload)
    },
    async checkChain () {
      if (!this.payload) return
      const payload = this.payload
      const token = this.checkToken
      this.checking = true
      this.checkError = ''
      try {
        const accounts = await this.$hive.api.getAccountsAsync([payload.u])
        if (token !== this.checkToken) return
        const account = accounts?.[0] || null
        this.accountExists = Boolean(account)
        this.keysMatch = account ? authoritiesMatchPayload(account, payload) : false
        this.hasChecked = true
      } catch {
        if (token !== this.checkToken) return
        this.checkError = t('claimStatus.checkError', { account: payload.u })
      } finally {
        if (token === this.checkToken) this.checking = false
      }
    },
    async copyClaimLink () {
      if (!this.payload) return
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined
      try {
        await copyToClipboard(buildClaimLink(this.payload, origin))
        this.$q.notify({
          message: t('claimStatus.copied'),
          color: 'primary',
          icon: 'content_copy',
          position: 'top',
          timeout: 1800
        })
      } catch {
        this.$q.notify({
          message: t('claimStatus.copyFailed'),
          color: 'negative',
          icon: 'error',
          position: 'top'
        })
      }
    }
  }
}
</script>

<style scoped>
.claim-status-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.claim-status-shell {
  width: min(840px, 100%);
  margin: 0 auto;
  display: grid;
  gap: var(--space-4);
}

.claim-status-card {
  background: var(--c-card);
}

.claim-status-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.claim-status-summary {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.claim-status-summary__main {
  min-width: 0;
}

.claim-status-username {
  margin: 0.15rem 0 0.35rem;
  font-size: var(--fs-xl);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.claim-status-meta {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.claim-status-meta code {
  color: var(--c-text-subtle);
  font-family: var(--font-mono);
}

.claim-status-badge {
  font-variant-numeric: tabular-nums;
}

.claim-status-title {
  margin: 0.2rem 0 var(--space-2);
  font-size: var(--fs-lg);
}

.claim-status-copy {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.claim-status-copy code {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
}

.claim-status-result {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.claim-status-result strong {
  display: block;
  margin-bottom: 0.25rem;
}

.claim-status-result p {
  margin: 0 0 var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.claim-status-result--ok > .q-icon {
  color: var(--c-positive);
}

.claim-status-result--bad > .q-icon,
.claim-status-result--error > .q-icon {
  color: var(--c-negative);
}

.claim-status-result--waiting > .q-icon {
  color: var(--c-text-faint);
}

.claim-status-banner {
  margin-top: var(--space-3);
  color: var(--c-text);
}

.claim-status-banner--error {
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
}

.claim-status-banner__copy {
  margin-top: 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.claim-status-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.claim-status-actions--form {
  margin-top: var(--space-3);
}

.claim-status-actions a {
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.claim-status-note {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

@media (max-width: 599px) {
  .claim-status-page {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }
}
</style>
