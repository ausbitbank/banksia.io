<template>
  <q-dialog
    :model-value="modelValue"
    aria-labelledby="tip-dialog-title"
    @update:model-value="$emit('update:modelValue', $event)"
    @show="onOpen"
  >
    <q-card class="tip-dialog" aria-labelledby="tip-dialog-title">
      <q-card-section class="tip-dialog__head">
        <q-avatar size="46px" class="tip-dialog__avatar">
          <q-img :src="avatar" :alt="$t('tipDialog.avatarAlt', { account })" />
        </q-avatar>
        <div class="tip-dialog__ident">
          <p class="tip-dialog__eyebrow">{{ $t('tipDialog.eyebrow') }}</p>
          <h2 id="tip-dialog-title" class="tip-dialog__title">{{ $t('tipDialog.title', { account }) }}</h2>
          <p class="tip-dialog__meta">
            <template v-if="displayName">{{ displayName }}</template>
            <template v-if="displayName && reputation"> · </template>
            <template v-if="reputation">{{ $t('tipDialog.reputation', { reputation }) }}</template>
            <template v-if="!displayName && !reputation">{{ $t('tipDialog.directWalletNote') }}</template>
          </p>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('tipDialog.closeAria')" :title="$t('common.close')" @click="close" />
      </q-card-section>

      <template v-if="!queued">
        <div class="tip-dialog__rails" role="tablist" :aria-label="$t('tipDialog.chooseMethod')">
          <button
            v-for="rail in rails"
            :key="rail.value"
            type="button"
            role="tab"
            class="tip-dialog__rail"
            :class="'tip-dialog__rail--' + rail.tone"
            :aria-selected="method === rail.value"
            :aria-controls="'tip-panel-' + rail.value"
            :id="'tip-tab-' + rail.value"
            :tabindex="method === rail.value ? 0 : -1"
            @click="selectMethod(rail.value)"
            @keydown.right.prevent="stepRail(1)"
            @keydown.left.prevent="stepRail(-1)"
          >
            <span class="tip-dialog__rail-icon" aria-hidden="true">
              <img v-if="rail.image" :src="rail.image" alt="" />
              <q-icon v-else :name="rail.icon" />
            </span>
            <span class="tip-dialog__rail-copy">
              <strong>{{ rail.label }}</strong>
              <small>{{ rail.hint }}</small>
            </span>
          </button>
        </div>

        <q-card-section
          v-if="method !== 'lightning'"
          class="tip-dialog__body"
          role="tabpanel"
          :id="'tip-panel-' + method"
          :aria-labelledby="'tip-tab-' + method"
        >
          <p class="tip-dialog__lede">
            {{ $t('tipDialog.lede', { account }) }}
          </p>

          <div class="tip-dialog__amount-head">
            <span class="tip-dialog__label">{{ $t('tipDialog.amount') }}</span>
            <span v-if="loggedInUser && walletReady" class="tip-dialog__balance">
              {{ $t('tipDialog.available') }} <strong>{{ availableLabel }}</strong> {{ method }}
            </span>
            <span v-else-if="loggedInUser" class="tip-dialog__balance" role="status">
              {{ $t('tipDialog.loadingBalance') }}
            </span>
          </div>

          <div class="tip-dialog__presets" role="group" :aria-label="$t('tipDialog.commonAmounts')">
            <button
              v-for="preset in presets"
              :key="preset"
              type="button"
              class="tip-dialog__preset"
              :class="{ 'is-selected': Number(amount) === preset }"
              :aria-pressed="Number(amount) === preset"
              @click="amount = String(preset)"
            >{{ preset }}</button>
          </div>

          <q-input
            v-model="amount"
            type="number"
            min="0"
            step="0.001"
            inputmode="decimal"
            outlined
            dense
            :label="$t('tipDialog.tipAmount')"
            :aria-label="$t('tipDialog.tipAmount')"
            class="tip-dialog__amount-input"
            :error="Boolean(amountError)"
            :error-message="amountError"
          >
            <template #append>
              <q-btn
                v-if="loggedInUser && availableBalance > 0"
                flat
                dense
                no-caps
                color="primary"
                :label="$t('tipDialog.max')"
                :aria-label="$t('tipDialog.useMax')"
                @click="useMax"
              />
              <span class="tip-dialog__suffix">{{ method }}</span>
            </template>
          </q-input>

          <div v-if="usdLabel" class="tip-dialog__approx">
            <q-icon name="payments" size="14px" aria-hidden="true" />
            <span>{{ $t('tipDialog.usdApprox', { amount: usdLabel }) }}</span>
          </div>

          <q-input
            v-model="note"
            type="textarea"
            autogrow
            maxlength="280"
            counter
            outlined
            dense
            :label="$t('tipDialog.noteLabel')"
            :aria-label="$t('tipDialog.noteLabel')"
            class="tip-dialog__note"
            :hint="$t('tipDialog.noteHint')"
          />

          <div class="tip-dialog__note-tools">
            <q-toggle
              v-if="canEncryptNote"
              v-model="encrypted"
              dense
              color="primary"
              :label="$t('tipDialog.encryptNote')"
              :disable="!note.trim()"
            />
            <span class="tip-dialog__note-hint">
              <q-icon :name="encrypted ? 'lock' : 'lock_open'" size="14px" aria-hidden="true" />
              {{ noteHint }}
            </span>
          </div>

          <div v-if="!loggedInUser" class="tip-dialog__notice">
            <q-icon name="info" size="16px" aria-hidden="true" />
            <span>{{ $t('tipDialog.signInNotice') }}</span>
          </div>

          <div class="tip-dialog__actions">
            <q-btn flat no-caps color="grey" :label="$t('common.cancel')" @click="close" />
            <q-btn
              v-if="!loggedInUser"
              unelevated
              no-caps
              color="primary"
              icon="login"
              :label="$t('tipDialog.signInToSend')"
              @click="signIn"
            />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              icon="volunteer_activism"
              :label="sendLabel"
              :disable="!canSend"
              @click="queueTip"
            />
          </div>
        </q-card-section>

        <q-card-section
          v-else
          class="tip-dialog__body tip-dialog__body--lightning"
          role="tabpanel"
          id="tip-panel-lightning"
          aria-labelledby="tip-tab-lightning"
        >
          <lightning-receive-form
            embedded
            intent="tip"
            :account="account"
            default-currency="sats"
            :default-amount="1000"
            default-receive-currency="hbd"
            :default-note="lightningNote"
            :presets="[1000, 5000, 10000, 21000]"
            @close="close"
            @paid="onLightningPaid"
          />
        </q-card-section>

        <div v-if="otherCoins.length" class="tip-dialog__more">
          <details>
            <summary>
              <q-icon name="account_balance_wallet" size="15px" aria-hidden="true" />
              <span>{{ $t('tipDialog.otherAddresses', { account }) }}</span>
              <q-icon name="expand_more" size="16px" class="tip-dialog__more-chevron" aria-hidden="true" />
            </summary>
            <ul class="tip-dialog__coin-list">
              <li v-for="coin in otherCoins" :key="coin.name" class="tip-dialog__coin">
                <span class="tip-dialog__coin-name">
                  <q-icon :name="coin.icon" size="16px" aria-hidden="true" />
                  {{ coin.label }}
                </span>
                <code :title="coin.address">{{ coin.address }}</code>
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="content_copy"
                  color="blue-grey"
                  :aria-label="$t('tipDialog.copyAddressAria', { coin: coin.label })"
                  :title="$t('tipDialog.copyAddressTitle')"
                  @click="copyAddress(coin)"
                />
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="open_in_new"
                  color="blue-grey"
                  :aria-label="$t('tipDialog.openWalletAria', { coin: coin.label })"
                  :title="$t('tipDialog.openWalletTitle')"
                  type="a"
                  :href="coin.link"
                  target="_blank"
                  rel="noopener noreferrer"
                />
              </li>
            </ul>
          </details>
        </div>
      </template>

      <q-card-section v-else class="tip-dialog__body">
        <div class="tip-dialog__queued" role="status" aria-live="polite">
          <q-icon :name="queuedOffline ? 'cloud_off' : 'check_circle'" size="28px" aria-hidden="true" />
          <div>
            <strong>{{ queuedOffline ? $t('tipDialog.queuedOffline') : $t('tipDialog.queuedForSigning') }}</strong>
            <p>{{ queuedSummary }}</p>
            <p v-if="queuedOffline">
              {{ $t('tipDialog.queuedOfflineHelp') }}
            </p>
            <p v-else>
              {{ $t('tipDialog.queuedHelp') }}
            </p>
          </div>
        </div>

        <div class="tip-dialog__queue-details">
          <span>{{ $t('tipDialog.queuedTransfer', { amount: queuedAmount, method, account }) }}</span>
          <span v-if="queuedMemo" class="tip-dialog__queue-memo">{{ $t('tipDialog.memo', { memo: queuedMemo }) }}</span>
        </div>

        <div class="tip-dialog__actions">
          <q-btn flat no-caps color="grey" icon="add" :label="$t('tipDialog.sendAnother')" @click="resetTip" />
          <q-btn unelevated no-caps color="primary" :label="$t('tipDialog.done')" @click="close" />
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { copyToClipboard } from 'quasar'
import { formatNumber, t } from 'src/i18n'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { safeJsonParse } from 'src/utils/safeHtml'
import { formatReputation } from 'src/services/comments'
import { getHivePrices } from 'src/services/prices'
import { parseAssetAmount } from 'src/services/signingInputs'
import { isOnline } from 'src/services/connectivity'
import { openLogin } from 'src/utils/openLogin'
import {
  applyMemoEncryptionPrefix,
  memoEncryptionAvailable,
  memoEncryptionUnavailableReason
} from 'src/services/memoEncryption'

const RAILS = [
  { value: 'HBD', label: 'HBD', hintKey: 'tipDialog.railHbdHint', tone: 'hbd', image: '/statics/hbd.svg' },
  { value: 'HIVE', label: 'HIVE', hintKey: 'tipDialog.railHiveHint', tone: 'hive', image: '/statics/hive.svg' },
  { value: 'lightning', label: 'Lightning', hintKey: 'tipDialog.railLightningHint', tone: 'lightning', image: '/statics/lightning.webp' }
]

const COIN_LABELS = {
  bitcoin: 'Bitcoin',
  litecoin: 'Litecoin',
  ethereum: 'Ethereum',
  dogecoin: 'Dogecoin'
}

const COIN_ICONS = {
  bitcoin: 'img:/statics/bitcoin.svg',
  litecoin: 'img:/statics/litecoin.svg',
  ethereum: 'img:/statics/ethereum.svg',
  dogecoin: 'img:/statics/dogecoin.svg'
}

function tipMemo (permlink) {
  const reference = String(permlink || '').slice(0, 48)
  return reference
    ? t('tipDialog.memoReference', { reference })
    : t('tipDialog.memoDefault')
}

export default {
  name: 'tipDialog',
  components: {
    LightningReceiveForm: defineAsyncComponent(() => import('components/lightning/LightningReceiveForm.vue'))
  },
  props: {
    modelValue: { type: Boolean, default: false },
    account: { type: String, required: true },
    permlink: { type: String, default: '' },
    defaultMethod: { type: String, default: 'HBD' }
  },
  emits: ['update:modelValue', 'sent'],
  data () {
    return {
      method: String(this.defaultMethod || '').toUpperCase() === 'HIVE' ? 'HIVE' : 'HBD',
      amount: '5',
      note: tipMemo(this.permlink),
      encrypted: false,
      prices: null,
      queued: false,
      queuedOffline: false,
      queuedAmount: '',
      queuedMemo: ''
    }
  },
  computed: {
    rails () {
      return RAILS.map(rail => ({ ...rail, hint: t(rail.hintKey) }))
    },
    accountData () {
      return this.$hiveStore.accounts[this.account] || null
    },
    accountMeta () {
      const posting = safeJsonParse(this.accountData?.posting_json_metadata)
      if (posting.profile && typeof posting.profile === 'object' && !Array.isArray(posting.profile) && Object.keys(posting.profile).length) {
        return posting
      }
      return safeJsonParse(this.accountData?.json_metadata)
    },
    profile () {
      const profile = this.accountMeta?.profile
      return profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : {}
    },
    displayName () {
      const value = typeof this.profile.name === 'string' ? this.profile.name.trim() : ''
      return value.slice(0, 80)
    },
    reputation () {
      if (!this.accountData) return ''
      const value = formatReputation(this.accountData.reputation)
      return value === '25' && !Number(this.accountData.reputation) ? '' : value
    },
    avatar () {
      return hiveAvatarUrl(this.account, 'medium')
    },
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    loginType () {
      return this.$hiveStore.user.loginType || ''
    },
    userAccount () {
      return this.$hiveStore.accounts[this.loggedInUser] || null
    },
    availableBalance () {
      if (!this.loggedInUser || !this.userAccount) return 0
      const value = this.method === 'HIVE' ? this.userAccount.balance : this.userAccount.hbd_balance
      const number = parseFloat(String(value || '').split(' ')[0])
      return Number.isFinite(number) ? number : 0
    },
    availableLabel () {
      return this.formatAmount(this.availableBalance)
    },
    walletReady () {
      return !this.loggedInUser || Boolean(this.userAccount)
    },
    presets () {
      return [1, 5, 10, 25]
    },
    parsedAmount () {
      return parseAssetAmount(this.amount, { precision: 3 })
    },
    amountValue () {
      return this.parsedAmount ? Number(this.parsedAmount) : 0
    },
    insufficient () {
      return Boolean(this.loggedInUser && this.userAccount && this.amountValue > this.availableBalance)
    },
    amountError () {
      if (!String(this.amount || '').trim()) return ''
      if (!this.parsedAmount) return t('tipDialog.amountError')
      if (this.insufficient) return t('tipDialog.insufficient', { method: this.method })
      return ''
    },
    canSend () {
      return Boolean(this.parsedAmount) && !this.insufficient && this.walletReady
    },
    sendLabel () {
      if (!this.parsedAmount) return t('tipDialog.sendTip')
      return t('tipDialog.sendAmount', { amount: this.formatAmount(this.amountValue), method: this.method })
    },
    canEncryptNote () {
      return memoEncryptionAvailable({ network: 'hive', loginType: this.loginType })
    },
    noteHint () {
      if (this.canEncryptNote) {
        if (this.encrypted) return t('tipDialog.noteEncrypted', { account: this.account })
        return t('tipDialog.noteEncryptionHint')
      }
      if (!this.loggedInUser) return t('tipDialog.notePublic')
      return memoEncryptionUnavailableReason({ network: 'hive', loginType: this.loginType })
    },
    defaultNote () {
      return tipMemo(this.permlink)
    },
    lightningNote () {
      return this.defaultNote
    },
    usdLabel () {
      if (!this.prices || !(this.amountValue > 0)) return ''
      const price = this.method === 'HIVE' ? Number(this.prices.hive?.usd) : Number(this.prices.hive_dollar?.usd)
      if (!Number.isFinite(price) || price <= 0) return ''
      return this.formatCurrency(this.amountValue * price)
    },
    otherCoins () {
      const supported = ['bitcoin', 'litecoin', 'ethereum', 'dogecoin']
      return supported
        .filter(coin => typeof this.profile[coin] === 'string' && this.profile[coin].trim())
        .map(coin => ({
          name: coin,
          label: COIN_LABELS[coin],
          icon: COIN_ICONS[coin],
          address: this.profile[coin].trim(),
          link: coin + ':' + this.profile[coin].trim()
        }))
    },
    queuedSummary () {
      return t('tipDialog.queuedSummary', {
        amount: this.formatAmount(this.amountValue),
        method: this.method,
        account: this.account
      })
    }
  },
  watch: {
    account () {
      this.loadAccounts()
    },
    defaultMethod (value) {
      const next = String(value || '').toUpperCase()
      if (next === 'HIVE' || next === 'HBD') this.method = next
    },
    loggedInUser () {
      this.loadAccounts()
    },
    method () {
      this.amount = '5'
      this.encrypted = false
    },
    note (value) {
      if (!String(value || '').trim()) this.encrypted = false
    },
    canEncryptNote (value) {
      if (!value) this.encrypted = false
    }
  },
  mounted () {
    this.loadAccounts()
  },
  methods: {
    loadAccounts () {
      if (this.account && this.$hiveStore.accounts[this.account] === undefined) {
        this.$hiveStore.getAccount(this.account)
      }
      if (this.loggedInUser && this.$hiveStore.accounts[this.loggedInUser] === undefined) {
        this.$hiveStore.getAccount(this.loggedInUser)
      }
    },
    async onOpen () {
      this.resetTip()
      this.loadAccounts()
      try {
        this.prices = await getHivePrices()
      } catch {
        this.prices = null
      }
    },
    selectMethod (value) {
      if (this.method === value) return
      this.method = value
    },
    stepRail (direction) {
      const index = this.rails.findIndex(rail => rail.value === this.method)
      const next = (index + direction + this.rails.length) % this.rails.length
      this.method = this.rails[next].value
      this.$nextTick(() => {
        const tab = document.getElementById('tip-tab-' + this.method)
        if (tab) tab.focus()
      })
    },
    useMax () {
      if (!(this.availableBalance > 0)) return
      this.amount = String(Math.floor(this.availableBalance * 1000) / 1000)
    },
    queueTip () {
      if (!this.loggedInUser) {
        this.signIn()
        return
      }
      if (!this.canSend) return
      const note = this.note.trim()
      const encrypt = this.encrypted && this.canEncryptNote
      const memo = note ? applyMemoEncryptionPrefix(note, encrypt).slice(0, 2048) : ''
      const offline = !isOnline()
      this.$hiveStore.addToQueue([
        this.loggedInUser,
        'active',
        ['transfer', {
          from: this.loggedInUser,
          to: this.account,
          amount: this.parsedAmount + ' ' + this.method,
          memo
        }]
      ])
      this.queuedAmount = this.parsedAmount
      this.queuedMemo = encrypt ? t('tipDialog.encryptedNote') : memo
      this.queuedOffline = offline
      this.queued = true
      this.$emit('sent', {
        method: this.method,
        amount: this.parsedAmount,
        account: this.account,
        memo,
        offline
      })
    },
    onLightningPaid (payload) {
      this.$emit('sent', { method: 'lightning', account: this.account, ...payload })
    },
    resetTip () {
      this.queued = false
      this.queuedOffline = false
      this.queuedAmount = ''
      this.queuedMemo = ''
      this.amount = '5'
      this.note = this.defaultNote
      this.encrypted = false
      if (this.method === 'lightning') {
        this.method = String(this.defaultMethod || '').toUpperCase() === 'HIVE' ? 'HIVE' : 'HBD'
      }
    },
    close () {
      this.$emit('update:modelValue', false)
    },
    signIn () {
      openLogin()
    },
    formatAmount (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '0'
      return formatNumber(number, { maximumFractionDigits: 3, minimumFractionDigits: 0 })
    },
    formatCurrency (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return ''
      const digits = number > 0 && number < 0.01 ? 4 : 2
      return formatNumber(number, { style: 'currency', currency: 'USD', maximumFractionDigits: digits })
    },
    copyAddress (coin) {
      Promise.resolve(copyToClipboard(coin.address)).then(() => {
        this.$q.notify({ message: t('tipDialog.copiedAddress', { coin: coin.label }), color: 'primary', icon: 'content_copy', timeout: 2000, position: 'top' })
      }).catch(() => {
        this.$q.notify({ message: t('tipDialog.copyFailed'), color: 'negative', timeout: 3000, position: 'top' })
      })
    }
  }
}
</script>

<style scoped>
.tip-dialog {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: 88vh;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--c-dialog);
}

.tip-dialog__head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0.9rem 1rem 0.8rem;
  border-bottom: 1px solid var(--border-subtle);
}

.tip-dialog__avatar {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--c-primary) 32%, transparent);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
}

.tip-dialog__ident {
  flex: 1;
  min-width: 0;
}

.tip-dialog__eyebrow {
  margin: 0;
  color: var(--c-primary-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.tip-dialog__title {
  margin: 0.08rem 0 0;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip-dialog__meta {
  margin: 0.12rem 0 0;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip-dialog__rails {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
  padding: 0.75rem 1rem 0;
}

.tip-dialog__rail {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  min-height: 46px;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text-muted);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.tip-dialog__rail:hover {
  border-color: color-mix(in srgb, var(--c-text) 20%, transparent);
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text);
}

.tip-dialog__rail[aria-selected='true'] {
  border-color: color-mix(in srgb, var(--rail-tone, var(--c-primary)) 55%, transparent);
  background: color-mix(in srgb, var(--rail-tone, var(--c-primary)) 9%, transparent);
  color: var(--c-text);
}

.tip-dialog__rail--hbd {
  --rail-tone: var(--c-positive);
}

.tip-dialog__rail--hive {
  --rail-tone: var(--c-primary);
}

.tip-dialog__rail--lightning {
  --rail-tone: var(--c-warning);
}

.tip-dialog__rail-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--rail-tone, var(--c-primary)) 12%, transparent);
}

.tip-dialog__rail-icon img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.tip-dialog__rail-icon .q-icon {
  color: var(--rail-tone, var(--c-primary));
  font-size: 17px;
}

.tip-dialog__rail-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}

.tip-dialog__rail-copy strong {
  overflow: hidden;
  font-size: var(--fs-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip-dialog__rail-copy small {
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  min-height: 0;
  overflow-y: auto;
  padding: 0.8rem 1rem 1rem;
}

.tip-dialog__body--lightning {
  padding: 0.85rem 1rem 1rem;
}

.tip-dialog__lede {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.tip-dialog__amount-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.tip-dialog__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.tip-dialog__balance {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.tip-dialog__balance strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.tip-dialog__presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.tip-dialog__preset {
  min-width: 44px;
  min-height: 30px;
  padding: 0 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 14%, transparent);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.tip-dialog__preset:hover {
  border-color: color-mix(in srgb, var(--c-primary) 45%, transparent);
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
  color: var(--c-text);
}

.tip-dialog__preset.is-selected {
  border-color: color-mix(in srgb, var(--c-primary) 60%, transparent);
  background: color-mix(in srgb, var(--c-primary) 14%, transparent);
  color: var(--c-text);
}

.tip-dialog__amount-input :deep(.q-field__native) {
  font-size: var(--fs-md);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.tip-dialog__suffix {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.tip-dialog__approx {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: -0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.tip-dialog__note-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.2rem 0.6rem;
}

.tip-dialog__note-hint {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.tip-dialog__note-hint .q-icon {
  flex: none;
}

.tip-dialog__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.tip-dialog__notice .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--c-warning);
}

.tip-dialog__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding-top: 0.2rem;
}

.tip-dialog__more {
  margin: 0 1rem 1rem;
  border-top: 1px solid var(--border-subtle);
  padding-top: 0.5rem;
}

.tip-dialog__more summary {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  cursor: pointer;
  list-style: none;
}

.tip-dialog__more summary::-webkit-details-marker {
  display: none;
}

.tip-dialog__more summary:hover {
  color: var(--c-text-muted);
}

.tip-dialog__more summary span {
  flex: 1;
}

.tip-dialog__more-chevron {
  flex: none;
  transition: transform 0.15s ease;
}

.tip-dialog__more[open] .tip-dialog__more-chevron {
  transform: rotate(180deg);
}

.tip-dialog__coin-list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.tip-dialog__coin {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.25rem 0.35rem 0.25rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.tip-dialog__coin-name {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.tip-dialog__coin code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip-dialog__queued {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.85rem 0.9rem;
  border: 1px solid color-mix(in srgb, var(--c-positive) 38%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-positive) 7%, transparent);
  color: var(--c-positive-soft);
}

.tip-dialog__queued > .q-icon {
  flex: none;
  color: var(--c-positive);
}

.tip-dialog__queued strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.tip-dialog__queued p {
  margin: 0.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tip-dialog__queue-details {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-top: 0.55rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.tip-dialog__queue-memo {
  overflow-wrap: anywhere;
  color: var(--c-text-faint);
}

@media (max-width: 599px) {
  .tip-dialog {
    width: calc(100vw - 16px);
    max-height: 90vh;
  }

  .tip-dialog__head {
    padding: 0.8rem 0.85rem 0.7rem;
  }

  .tip-dialog__rails {
    padding: 0.65rem 0.85rem 0;
  }

  .tip-dialog__rail {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    min-height: 58px;
    padding: 0.4rem;
  }

  .tip-dialog__rail-copy small {
    display: none;
  }

  .tip-dialog__body {
    padding: 0.7rem 0.85rem 0.85rem;
  }

  .tip-dialog__more {
    margin: 0 0.85rem 0.85rem;
  }
}
</style>
