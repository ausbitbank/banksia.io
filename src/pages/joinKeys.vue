<template>
  <q-page class="join-keys-page">
    <div class="join-keys-shell">
      <page-header
        :eyebrow="$t('joinKeys.eyebrow')"
        :title="$t('joinKeys.title')"
        :intro="$t('joinKeys.intro')"
      >
        <template #actions>
          <q-btn no-caps flat color="primary" icon="arrow_back" :label="$t('joinKeys.backToJoin')" to="/join" />
        </template>
      </page-header>

      <div class="join-keys-layout">
        <q-card flat bordered class="join-keys-card">
          <q-card-section>
            <div class="join-step">
              <span class="join-step__num">1</span>
              <div>
                <h2 class="join-step__title">{{ $t('joinKeys.step1Title') }}</h2>
                <p class="join-step__copy">{{ $t('joinKeys.step1Copy') }}</p>
              </div>
            </div>

            <div class="join-username">
              <q-input
                v-model="username"
                :label="$t('joinKeys.usernameLabel')"
                outlined
                dense
                autocomplete="off"
                spellcheck="false"
                :error="Boolean(usernameError)"
                :error-message="usernameError"
                :loading="checking"
                @blur="checkUsernameAvailability()"
                @keyup.enter="checkUsernameAvailability()"
              >
                <template #prepend><span class="join-at">@</span></template>
              </q-input>
              <q-btn
                no-caps
                outline
                color="primary"
                :label="$t('joinKeys.checkAvailability')"
                :loading="checking"
                :disable="Boolean(validateUsername(username))"
                @click="checkUsernameAvailability()"
              />
            </div>

            <div v-if="available === true" class="join-status join-status--ok" role="status">
              <q-icon name="check_circle" size="16px" aria-hidden="true" />
              <strong>{{ $t('joinKeys.available', { username: '@' + username }) }}</strong>
            </div>
            <div v-else-if="available === false" class="join-status join-status--bad" role="status">
              <q-icon name="error" size="16px" aria-hidden="true" />
              <strong>{{ $t('joinKeys.registered', { username: '@' + username }) }}</strong>
              <router-link :to="'/@' + username">{{ $t('joinKeys.viewAccount') }}</router-link>
            </div>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="join-step">
              <span class="join-step__num">2</span>
              <div>
                <h2 class="join-step__title">{{ $t('joinKeys.step2Title') }}</h2>
                <p class="join-step__copy">{{ $t('joinKeys.step2Copy') }}</p>
              </div>
            </div>

            <q-btn
              v-if="!keys"
              no-caps
              unelevated
              color="primary"
              icon="enhanced_encryption"
              :label="$t('joinKeys.generateKeys')"
              :disable="available !== true"
              :loading="generating"
              @click="generateKeysForUser()"
            />
            <p v-else class="join-step__copy">{{ $t('joinKeys.keysGenerated', { username: '@' + keys.username }) }}</p>
          </q-card-section>

          <template v-if="keys">
            <q-separator />
            <q-card-section>
              <div class="join-step">
                <span class="join-step__num">3</span>
                <div>
                  <h2 class="join-step__title">{{ $t('joinKeys.step3Title') }}</h2>
                  <p class="join-step__copy">{{ $t('joinKeys.step3Copy') }}</p>
                </div>
              </div>

              <q-banner class="join-warning" rounded>
                <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
                <strong>{{ $t('joinKeys.warningTitle') }}</strong>
                <div class="join-warning__copy">
                  {{ $t('joinKeys.warningCopy') }}
                </div>
              </q-banner>

              <div role="group" class="join-key-list" :aria-label="$t('joinKeys.credentialsAria')">
                <div v-for="row in keyRows" :key="row.label" class="join-key-row">
                  <span class="join-key-row__label">{{ row.label }}</span>
                  <code class="join-key-row__value">{{ row.value }}</code>
                  <q-btn dense flat round icon="content_copy" :aria-label="$t('joinKeys.copyKeyAria', { label: row.label })" @click="copy(row.value, row.label)" />
                </div>
              </div>

              <div class="join-key-actions">
                <q-btn no-caps outline color="primary" icon="download" :label="$t('joinKeys.downloadBackup')" @click="downloadKeys()" />
                <q-btn no-caps outline color="primary" icon="content_copy" :label="$t('joinKeys.copyAll')" @click="copy(JSON.stringify(keys, null, 2), $t('joinKeys.keysLabel'))" />
                <q-btn
                  no-caps
                  outline
                  color="primary"
                  icon="img:/statics/hive-keychain.svg"
                  :label="$t('joinKeys.importKeychain')"
                  :loading="keychainImporting"
                  @click="importKeysToKeychain()"
                />
              </div>

              <q-checkbox v-model="confirmedSaved" :label="$t('joinKeys.confirmSaved')" class="join-confirm" />
            </q-card-section>

            <q-separator />
            <q-card-section>
              <div class="join-step">
                <span class="join-step__num">4</span>
                <div>
                  <h2 class="join-step__title">{{ $t('joinKeys.step4Title') }}</h2>
                  <p class="join-step__copy">
                    {{ $t('joinKeys.shareCopyBefore') }}
                    <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#{{ brand.discordAccountCreationChannel }}</a>
                    {{ $t('joinKeys.shareCopyAfter') }}
                  </p>
                </div>
              </div>

              <q-input
                :model-value="claimLink"
                readonly
                outlined
                dense
                :label="$t('joinKeys.claimLinkLabelLong')"
                class="join-claim-input"
              >
                <template #append>
                  <q-btn dense flat round icon="content_copy" :aria-label="$t('joinKeys.copyClaimLinkAria')" :disable="!confirmedSaved" @click="copy(claimLink, $t('joinKeys.claimLinkLabel'))" />
                </template>
              </q-input>

              <div class="join-claim-meta">
                <span>{{ $t('joinKeys.keyFingerprint') }} <code>{{ fingerprint || '…' }}</code></span>
                <span v-if="claimAgeLabel">{{ claimAgeLabel }}</span>
              </div>

              <details v-if="confirmedSaved" class="join-qr">
                <summary>{{ $t('joinKeys.showQr') }}</summary>
                <div class="join-qr__body">
                  <device-pairing-qr
                    :text="claimLink"
                    :label="$t('joinKeys.qrLabel', { username: keys.username })"
                    :size="180"
                  />
                  <p class="join-step__copy">{{ $t('joinKeys.scanHint') }}</p>
                </div>
              </details>

              <div class="join-key-actions">
                <q-btn
                  no-caps
                  unelevated
                  color="primary"
                  icon="link"
                  :label="$t('joinKeys.copyClaimLink')"
                  :disable="!confirmedSaved"
                  @click="copy(claimLink, $t('joinKeys.claimLinkLabel'))"
                />
                <q-btn
                  no-caps
                  outline
                  color="primary"
                  icon="forum"
                  :label="$t('joinKeys.copyDiscordPost')"
                  :disable="!confirmedSaved"
                  @click="copySponsorMessage()"
                />
                <q-btn no-caps flat color="primary" icon="refresh" :label="$t('joinKeys.checkCreated')" :loading="checkingCreated" @click="checkCreated()" />
              </div>

              <p class="join-step__copy q-mt-md">
                {{ $t('joinKeys.claimNoticePart1') }}
                <router-link to="/join#recovery">{{ $t('joinKeys.recoveryPolicy') }}</router-link>{{ $t('joinKeys.claimNoticePart2') }}
                <router-link to="/join/claim-status">{{ $t('joinKeys.claimStatusPage') }}</router-link>
                {{ $t('joinKeys.claimNoticePart3') }}
              </p>
            </q-card-section>
          </template>
        </q-card>

        <aside class="join-keys-aside">
          <q-card flat bordered class="join-aside-card">
            <q-card-section>
              <div class="join-eyebrow">{{ $t('joinKeys.nextTitle') }}</div>
              <ol class="join-aside-list">
                <li>{{ $t('joinKeys.next1') }}</li>
                <li>{{ $t('joinKeys.next2') }}</li>
                <li>{{ $t('joinKeys.next3') }}</li>
                <li>{{ $t('joinKeys.next4') }}</li>
              </ol>
              <q-btn
                no-caps
                outline
                color="primary"
                icon="login"
                :label="$t('joinKeys.signInNew')"
                @click="openSignIn"
              />
            </q-card-section>
          </q-card>

          <q-card flat bordered class="join-aside-card">
            <q-card-section>
              <div class="join-eyebrow">{{ $t('joinKeys.noSponsorTitle') }}</div>
              <p class="join-aside-copy">
                {{ $t('joinKeys.noSponsorPart1') }}
                <strong>#{{ brand.discordAccountCreationChannel }}</strong>
                {{ $t('joinKeys.noSponsorPart2') }}
              </p>
              <div class="join-key-actions">
                <q-btn
                  no-caps
                  unelevated
                  color="primary"
                  icon="forum"
                  :label="$t('joinKeys.openDiscord')"
                  :href="brand.discordAccountCreationUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                />
                <q-btn no-caps outline color="primary" icon="groups" :label="$t('joinKeys.seeProviders')" to="/join" />
                <q-btn no-caps outline color="primary" icon="paid" :label="$t('joinKeys.payWithCrypto')" to="/join/hivedex" />
              </div>
              <p class="join-aside-copy">{{ $t('joinKeys.providersHint') }}</p>
              <p class="join-aside-copy">
                <router-link to="/join#free-sponsor-pool">{{ $t('joinKeys.freePoolLink') }}</router-link>
                · <router-link to="/join#recovery">{{ $t('joinKeys.recoveryPolicy') }}</router-link>
              </p>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="join-aside-card">
            <q-card-section>
              <div class="join-eyebrow">{{ $t('joinKeys.safetyTitle') }}</div>
              <p class="join-aside-copy">{{ $t('joinKeys.safetyCopy') }}</p>
            </q-card-section>
          </q-card>

          <key-backup-verifier-card />
        </aside>
      </div>

      <p class="join-keys-footnote">{{ $t('joinKeys.footnote') }}</p>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import { setPageMeta } from 'src/utils/pageMeta'
import { validateAccountName } from 'src/services/hive/hiveNames'
import { createPassword, generateKeys } from 'src/services/hive/hiveTx'
import { importKeysToKeychain as importKeysToKeychainService } from 'src/services/keychainAccounts'
import {
  authoritiesMatchPayload,
  buildClaimLink,
  buildClaimPayload,
  claimAgeDays,
  claimFingerprint,
  publicKeysFromAuthorities
} from 'src/services/account/accountClaim'
import PageHeader from 'components/ui/PageHeader.vue'
import DevicePairingQr from 'components/DevicePairingQr.vue'
import KeyBackupVerifierCard from 'src/components/security/KeyBackupVerifierCard.vue'

import { BRAND } from 'src/config/brand'
import unsavedKeys from 'src/mixins/unsavedKeys'
import { openLogin } from 'src/utils/openLogin'
import { t } from 'src/i18n'

export default {
  name: 'joinKeysPage',
  mixins: [unsavedKeys],
  components: { PageHeader, DevicePairingQr, KeyBackupVerifierCard },
  data () {
    return {
      brand: BRAND,
      username: '',
      usernameError: '',
      checking: false,
      generating: false,
      available: null,
      keys: null,
      generatedAuthorities: null,
      claimPayload: null,
      claimLink: '',
      fingerprint: '',
      confirmedSaved: false,
      checkingCreated: false,
      keychainImporting: false
    }
  },
  computed: {
    keyRows () {
      if (!this.keys) return []
      return [
        { label: t('joinKeys.keyMasterPassword'), value: this.keys.password },
        { label: t('joinKeys.keyOwner'), value: this.keys.owner },
        { label: t('joinKeys.keyActive'), value: this.keys.active },
        { label: t('joinKeys.keyPosting'), value: this.keys.posting },
        { label: t('joinKeys.keyMemo'), value: this.keys.memo }
      ]
    },
    claimAgeLabel () {
      if (!this.claimPayload) return ''
      const days = claimAgeDays(this.claimPayload)
      if (days === null) return ''
      if (days < 1) return t('joinKeys.createdToday')
      return t('joinKeys.createdDaysAgo', { count: Math.floor(days) })
    },
    sponsorMessage () {
      const name = this.keys?.username || 'username'
      const link = this.claimLink || t('joinKeys.claimLinkPlaceholder')
      return [
        t('joinKeys.sponsorMessageIntro'),
        '',
        t('joinKeys.sponsorMessageUsername', { name }),
        t('joinKeys.sponsorMessageLink', { link }),
        '',
        t('joinKeys.sponsorMessageFooter', { channel: this.brand.discordAccountCreationChannel })
      ].join('\n')
    }
  },
  watch: {
    username (value) {
      this.available = null
      this.usernameError = value ? (validateAccountName(value.trim().toLowerCase()) || '') : ''
      if (this.keys && value.trim().toLowerCase() !== this.keys.username) {
        this.resetGenerated()
      }
    }
  },
  mounted () {
    setPageMeta({
      title: t('joinKeys.metaTitle'),
      description: t('joinKeys.metaDescription'),
      url: '/join/keys'
    })
  },
  methods: {
    openSignIn () {
      openLogin()
    },
    validateUsername (value) {
      return validateAccountName(String(value || '').trim().toLowerCase())
    },
    async checkUsernameAvailability () {
      const name = String(this.username || '').trim().toLowerCase()
      this.username = name
      this.usernameError = this.validateUsername(name) || ''
      if (this.usernameError) {
        this.available = null
        return
      }
      this.checking = true
      try {
        const accounts = await this.$hive.api.getAccountsAsync([name])
        if (name !== String(this.username || '').trim().toLowerCase()) return
        this.available = accounts.length === 0
      } catch {
        this.available = null
        this.usernameError = t('joinKeys.checkFailed')
      } finally {
        this.checking = false
      }
    },
    async generateKeysForUser () {
      if (this.generating) return
      const name = String(this.username || '').trim().toLowerCase()
      this.username = name
      this.usernameError = this.validateUsername(name) || ''
      if (this.usernameError || this.available !== true) return

      this.generating = true
      try {
        const password = await createPassword()
        const generated = await generateKeys(name, password)
        const publicKeys = publicKeysFromAuthorities(generated)
        const payload = buildClaimPayload({ username: name, ...publicKeys })
        this.keys = { username: name, password, ...generated.privateKeys }
        this.generatedAuthorities = generated
        this.claimPayload = payload
        this.claimLink = buildClaimLink(payload)
        this.confirmedSaved = false
        this.fingerprint = await claimFingerprint(payload)
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || t('joinKeys.generateFailed'),
          position: 'top'
        })
      } finally {
        this.generating = false
      }
    },
    resetGenerated () {
      this.keys = null
      this.generatedAuthorities = null
      this.claimPayload = null
      this.claimLink = ''
      this.fingerprint = ''
      this.confirmedSaved = false
    },
    async copy (value, label) {
      try {
        await copyToClipboard(String(value || ''))
        this.$q.notify({
          message: t('joinKeys.copiedLabel', { label }),
          color: 'primary',
          icon: 'content_copy',
          position: 'top',
          timeout: 1800
        })
      } catch {
        this.$q.notify({ message: t('joinKeys.copyFailedLabel', { label }), color: 'negative', icon: 'error', position: 'top' })
      }
    },
    async copySponsorMessage () {
      if (!this.confirmedSaved || !this.claimLink) return
      try {
        await copyToClipboard(this.sponsorMessage)
        this.$q.notify({
          message: t('joinKeys.discordCopied', { channel: this.brand.discordAccountCreationChannel }),
          color: 'primary',
          icon: 'content_copy',
          position: 'top',
          timeout: 2400
        })
      } catch {
        this.$q.notify({
          message: t('joinKeys.discordCopyFailed'),
          color: 'negative',
          icon: 'error',
          position: 'top'
        })
      }
    },
    downloadKeys () {
      if (!this.keys) return
      const status = exportFile(this.keys.username + '-HiveKeys.txt', JSON.stringify(this.keys, null, 2))
      if (status === true) {
        this.$q.notify({ message: t('joinKeys.downloaded', { file: this.keys.username + '-HiveKeys.txt' }), color: 'primary', icon: 'download', position: 'top' })
      } else {
        this.$q.notify({ message: t('joinKeys.downloadFailed', { status }), color: 'negative', icon: 'error', position: 'top' })
      }
    },
    async importKeysToKeychain () {
      if (!this.keys || this.keychainImporting) return
      this.keychainImporting = true
      try {
        const result = await importKeysToKeychainService(this.keys)
        this.$q.notify({
          message: result.message,
          color: result.success ? 'green' : 'orange',
          icon: result.success ? 'check_circle' : 'info',
          position: 'top'
        })
      } finally {
        this.keychainImporting = false
      }
    },
    async checkCreated () {
      if (!this.keys?.username) return
      this.checkingCreated = true
      try {
        const accounts = await this.$hive.api.getAccountsAsync([this.keys.username])
        if (accounts.length) {
          if (!authoritiesMatchPayload(accounts[0], this.claimPayload)) {
            this.$q.notify({
              message: t('joinKeys.keysMismatch', { username: this.keys.username }),
              color: 'red',
              icon: 'report',
              position: 'top',
              timeout: 10000
            })
            return
          }
          this.$q.notify({
            message: t('joinKeys.accountReady', { username: this.keys.username }),
            color: 'green',
            icon: 'check_circle',
            position: 'top',
            timeout: 5000
          })
        } else {
          this.$q.notify({
            message: t('joinKeys.notCreatedYet'),
            color: 'orange',
            icon: 'schedule',
            position: 'top',
            timeout: 4000
          })
        }
      } catch {
        this.$q.notify({ message: t('joinKeys.checkAccountFailed'), color: 'negative', icon: 'error', position: 'top' })
      } finally {
        this.checkingCreated = false
      }
    }
  }
}
</script>

<style scoped>
.join-keys-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.join-keys-shell {
  width: min(1120px, 100%);
  margin: 0 auto;
}

.join-keys-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 320px);
  gap: var(--space-4);
  align-items: start;
}

.join-keys-card {
  background: var(--c-card);
}

.join-step {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  margin-bottom: var(--space-3);
}

.join-step__num {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-primary) 16%, transparent);
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 700;
}

.join-step__title {
  margin: 0 0 0.2rem;
  font-size: var(--fs-base);
  font-weight: 600;
}

.join-step__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.join-username {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
}

.join-at {
  color: var(--c-text-faint);
  font-weight: 600;
}

.join-status {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-top: var(--space-2);
  font-size: var(--fs-xs);
}

.join-status a {
  color: var(--c-link);
}

.join-status--ok {
  color: var(--c-positive);
}

.join-status--bad {
  color: var(--c-negative);
}

.join-warning {
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  color: var(--c-text);
}

.join-warning__copy {
  margin-top: 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.join-key-list {
  margin: var(--space-3) 0;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.join-key-row {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: center;
  padding: 0.5rem 0.65rem;
  border-bottom: 1px solid var(--c-border-subtle);
}

.join-key-row:last-child {
  border-bottom: 0;
}

.join-key-row__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.join-key-row__value {
  min-width: 0;
  overflow: hidden;
  color: var(--c-text);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.join-key-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.join-confirm {
  margin-top: var(--space-3);
  font-size: var(--fs-sm);
}

.join-claim-input {
  margin-top: var(--space-2);
}

.join-claim-meta {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin: var(--space-2) 0 var(--space-3);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.join-claim-meta code {
  color: var(--c-text-subtle);
  font-family: var(--font-mono);
}

.join-qr {
  margin: 0 0 var(--space-3);
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
}

.join-qr summary {
  color: var(--c-link);
  cursor: pointer;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.join-qr__body {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.join-qr__body .join-step__copy {
  flex: 1 1 12rem;
}

.join-keys-aside {
  display: grid;
  gap: var(--space-3);
}

.join-aside-card {
  background: var(--c-card);
}

.join-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.join-aside-list {
  margin: var(--space-2) 0 0;
  padding-left: 1.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.join-aside-list li + li {
  margin-top: 0.4rem;
}

.join-aside-copy {
  margin: var(--space-2) 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.join-aside-copy a {
  color: var(--c-link);
  font-weight: 600;
}

.join-keys-footnote {
  margin: var(--space-4) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

@media (max-width: 899px) {
  .join-keys-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .join-keys-page {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }

  .join-username {
    grid-template-columns: minmax(0, 1fr);
  }

  .join-key-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .join-key-row__label {
    grid-column: 1 / -1;
  }
}
</style>
