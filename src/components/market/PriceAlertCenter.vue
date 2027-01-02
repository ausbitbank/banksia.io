<template>
  <q-card id="price-alerts" flat bordered class="home-card home-panel alert-center">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('priceAlertCenter.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('marketsPage.linkPriceAlerts') }}</h2>
      </div>
      <q-btn
        flat
        dense
        no-caps
        icon="refresh"
        :label="$t('priceAlertCenter.checkNow')"
        :loading="checking"
        @click="refresh(true)"
      />
    </q-card-section>

    <div class="alert-center__body">
      <p class="alert-center__copy">
        {{ $t('priceAlertCenter.copy') }}
      </p>

      <div class="alert-center__snapshot" role="status" aria-live="polite">
        <span class="alert-center__quote">
          <span class="alert-center__quote-label">HIVE/USD</span>
          <strong>{{ hiveUsd === null ? '—' : formatAlertUsd(hiveUsd) }}</strong>
        </span>
        <span class="alert-center__quote">
          <span class="alert-center__quote-label">HBD/USD</span>
          <strong>{{ hbdUsd === null ? '—' : formatAlertUsd(hbdUsd) }}</strong>
        </span>
        <span v-if="lastChecked" class="alert-center__checked">{{ $t('priceAlertCenter.checkedAt', { time: formatCheckedTime(lastChecked) }) }}</span>
        <span v-if="dataError" class="alert-center__error" role="alert">{{ dataError }}</span>
      </div>

      <form class="alert-center__form" @submit.prevent="addRule">
        <div class="alert-center__types" role="group" :aria-label="$t('priceAlertCenter.alertAssetAria')">
          <button
            type="button"
            :class="{ 'is-active': newKind === 'hive-usd' }"
            :aria-pressed="newKind === 'hive-usd'"
            @click="newKind = 'hive-usd'"
          >HIVE/USD</button>
          <button
            type="button"
            :class="{ 'is-active': newKind === 'hbd-peg' }"
            :aria-pressed="newKind === 'hbd-peg'"
            @click="newKind = 'hbd-peg'"
          >{{ $t('priceAlertCenter.kindHbdPeg') }}</button>
          <button
            type="button"
            :class="{ 'is-active': newKind === 'he-token' }"
            :aria-pressed="newKind === 'he-token'"
            @click="newKind = 'he-token'"
          >{{ $t('priceAlertCenter.kindHeToken') }}</button>
        </div>

        <div class="alert-center__row">
          <label v-if="newKind === 'he-token'" class="alert-center__field alert-center__field--symbol">
            <span>{{ $t('priceAlertCenter.tokenSymbol') }}</span>
            <input
              :value="newSymbol"
              type="text"
              inputmode="text"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              maxlength="32"
              placeholder="LEO"
              @input="onSymbolInput"
            >
          </label>
          <div class="alert-center__direction" role="group" :aria-label="$t('priceAlertCenter.alertDirectionAria')">
            <button
              type="button"
              :class="{ 'is-active': newDirection === 'above' }"
              :aria-pressed="newDirection === 'above'"
              @click="newDirection = 'above'"
            >{{ $t('recipesPage.above') }}</button>
            <button
              type="button"
              :class="{ 'is-active': newDirection === 'below' }"
              :aria-pressed="newDirection === 'below'"
              @click="newDirection = 'below'"
            >{{ $t('recipesPage.below') }}</button>
          </div>
          <label class="alert-center__field">
            <span>{{ targetLabel }}</span>
            <input
              v-model.trim="newTarget"
              type="text"
              inputmode="decimal"
              placeholder="0.00"
              autocomplete="off"
            >
          </label>
        </div>

        <p class="alert-center__hint">{{ kindHint }}</p>

        <div class="alert-center__form-foot">
          <q-btn
            type="submit"
            no-caps
            unelevated
            color="primary"
            text-color="black"
            icon="add_alert"
            :label="$t('priceAlertCenter.addAlert')"
            :disable="!canAdd"
          />
        </div>
      </form>

      <div class="alert-center__block">
        <h3 class="alert-center__block-title">
          {{ $t('priceAlertCenter.activeRules') }} <span class="alert-center__count">{{ state.rules.length }}</span>
        </h3>
        <ul v-if="state.rules.length" class="alert-center__list">
          <li v-for="rule in state.rules" :key="rule.id" class="alert-center__rule">
            <div class="alert-center__rule-copy">
              <span class="alert-center__rule-label">{{ alertRuleLabel(rule) }}</span>
              <span class="alert-center__rule-kind">{{ kindLabel(rule.kind) }}</span>
            </div>
            <button
              type="button"
              class="alert-center__remove"
              :aria-label="$t('priceAlertCenter.removeRuleAria', { label: alertRuleLabel(rule) })"
              @click="removeRule(rule.id)"
            >{{ $t('common.remove') }}</button>
          </li>
        </ul>
        <p v-else class="alert-center__empty">
          {{ $t('priceAlertCenter.noRules') }}
        </p>
      </div>

      <div class="alert-center__block">
        <div class="alert-center__block-head">
          <h3 class="alert-center__block-title">
            {{ $t('priceAlertCenter.triggeredHistory') }} <span class="alert-center__count">{{ state.history.length }}</span>
          </h3>
          <q-btn
            v-if="state.history.length"
            flat
            dense
            no-caps
            size="sm"
            :label="$t('priceAlertCenter.clearHistory')"
            @click="clearHistory"
          />
        </div>
        <ul v-if="state.history.length" class="alert-center__history">
          <li v-for="entry in state.history" :key="entry.id" class="alert-center__history-item">
            <div class="alert-center__history-message">{{ entry.message }}</div>
            <div class="alert-center__history-meta">
              <span>{{ alertHistoryLabel(entry) }}</span>
              <span>{{ formatHistoryTime(entry.triggeredAt) }}</span>
            </div>
          </li>
        </ul>
        <p v-else class="alert-center__empty">{{ $t('priceAlertCenter.noHistory') }}</p>
      </div>

      <div class="alert-center__notifications">
        <div class="alert-center__notify-copy">
          <strong>{{ $t('priceAlertCenter.browserNotifications') }}</strong>
          <p v-if="notificationPermission === 'unsupported'">
            {{ $t('priceAlertCenter.notificationsUnsupported') }}
          </p>
          <p v-else-if="notificationPermission === 'denied'">
            {{ $t('priceAlertCenter.notificationsBlocked') }}
          </p>
          <p v-else>
            {{ $t('priceAlertCenter.notificationsOptional') }}
          </p>
        </div>
        <q-btn
          v-if="notificationPermission !== 'unsupported' && notificationPermission !== 'denied'"
          flat
          dense
          no-caps
          :icon="notificationsActive ? 'notifications_off' : 'notifications_active'"
          :label="notificationsActive ? $t('priceAlertCenter.disableNotifications') : $t('priceAlertCenter.enableNotifications')"
          :aria-pressed="notificationsActive"
          @click="toggleNotifications"
        />
      </div>
    </div>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { pollWhileVisible } from 'src/services/polling'
import { getHivePrices } from 'src/services/prices'
import { getHiveEngine } from 'src/services/hive/hiveEngine'
import { numberOrNull } from 'src/services/market/market'
import {
  EXTERNAL_ALERT_KINDS,
  addAlertRule,
  alertHistoryLabel,
  alertRuleLabel,
  clearAlertHistory,
  createAlertRule,
  emptyAlertCenterState,
  evaluateAlertRules,
  formatAlertUsd,
  loadAlertCenter,
  notifyBrowserAlert,
  recordTriggeredAlerts,
  removeAlertRule,
  setAlertNotificationsEnabled,
  subscribeAlertCenter
} from 'src/services/market/priceAlertCenter'

const SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/
const TOKEN_POLL_INTERVAL_MS = 15000

const KIND_KEYS = {
  'hive-usd': 'priceAlertCenter.kindHiveUsd',
  'hbd-peg': 'priceAlertCenter.kindHbdPeg',
  'he-token': 'priceAlertCenter.kindHeToken',
  'market-price': 'priceAlertCenter.kindMarketPrice',
  imbalance: 'priceAlertCenter.kindImbalance',
  wall: 'priceAlertCenter.kindWall'
}

export default {
  name: 'PriceAlertCenter',
  data () {
    return {
      state: emptyAlertCenterState(),
      unsubscribe: null,
      poller: null,
      hiveUsd: null,
      hbdUsd: null,
      tokenPrices: {},
      lastChecked: null,
      checking: false,
      refreshing: false,
      dataError: '',
      notificationPermission: 'unsupported',
      newKind: 'hive-usd',
      newDirection: 'above',
      newSymbol: '',
      newTarget: ''
    }
  },
  computed: {
    targetLabel () {
      if (this.newKind === 'hive-usd') return this.$t('priceAlertCenter.targetHivePrice')
      if (this.newKind === 'hbd-peg') return this.$t('priceAlertCenter.targetHbdPrice')
      return this.$t('priceAlertCenter.targetTokenPrice')
    },
    kindHint () {
      if (this.newKind === 'hive-usd') return this.$t('priceAlertCenter.hintHive')
      if (this.newKind === 'hbd-peg') return this.$t('priceAlertCenter.hintHbdPeg')
      return this.$t('priceAlertCenter.hintToken')
    },
    canAdd () {
      const target = Number(this.newTarget)
      if (!(Number.isFinite(target) && target > 0)) return false
      if (this.newKind === 'he-token') {
        return SYMBOL_PATTERN.test(this.normalizedSymbol)
      }
      return true
    },
    normalizedSymbol () {
      return String(this.newSymbol || '').trim().toUpperCase()
    },
    heSymbols () {
      const symbols = new Set()
      for (const rule of this.state.rules) {
        if (rule.kind === 'he-token' && rule.symbol) symbols.add(rule.symbol)
      }
      return [...symbols]
    },
    notificationsActive () {
      return this.state.notificationsEnabled && this.notificationPermission === 'granted'
    }
  },
  mounted () {
    this.state = loadAlertCenter()
    this.unsubscribe = subscribeAlertCenter(state => {
      this.state = state
    })
    this.refreshNotificationPermission()
    this.refresh()
    this.poller = pollWhileVisible(() => this.refresh(), TOKEN_POLL_INTERVAL_MS, { immediate: false })
    this.poller.start()
  },
  beforeUnmount () {
    if (this.poller) this.poller.stop()
    this.poller = null
    if (typeof this.unsubscribe === 'function') this.unsubscribe()
    this.unsubscribe = null
  },
  methods: {
    formatAlertUsd,
    alertRuleLabel,
    alertHistoryLabel,
    kindLabel (kind) {
      return KIND_KEYS[kind] ? this.$t(KIND_KEYS[kind]) : kind
    },
    formatCheckedTime (timestamp) {
      return dayjs(timestamp).format('HH:mm:ss')
    },
    formatHistoryTime (timestamp) {
      return dayjs(timestamp).format('MMM D, HH:mm')
    },
    onSymbolInput (event) {
      this.newSymbol = String(event?.target?.value || '')
        .toUpperCase()
        .replace(/[^A-Z0-9._-]/g, '')
    },
    refreshNotificationPermission () {
      if (typeof Notification === 'undefined') {
        this.notificationPermission = 'unsupported'
        return
      }
      this.notificationPermission = Notification.permission || 'default'
    },
    async refresh (manual = false) {
      if (this.refreshing) return
      this.refreshing = true
      if (manual) this.checking = true
      try {
        const symbols = this.heSymbols
        const metricPromise = symbols.length
          ? Promise.resolve().then(() => getHiveEngine().find('market', 'metrics', { symbol: { $in: symbols } }, 1000, 0, []))
          : Promise.resolve([])
        const [priceResult, metricResult] = await Promise.allSettled([
          getHivePrices(),
          metricPromise
        ])
        let failed = false

        if (priceResult.status === 'fulfilled') {
          const prices = priceResult.value || {}
          const hive = numberOrNull(prices?.hive?.usd)
          const hbd = numberOrNull(prices?.hive_dollar?.usd)
          if (hive !== null && hive > 0) this.hiveUsd = hive
          else failed = true
          if (hbd !== null && hbd > 0) this.hbdUsd = hbd
        } else {
          failed = true
        }

        if (metricResult.status === 'fulfilled') {
          const rows = Array.isArray(metricResult.value) ? metricResult.value : []
          const bySymbol = new Map()
          for (const row of rows) {
            if (row?.symbol) bySymbol.set(String(row.symbol).toUpperCase(), row)
          }
          const next = {}
          for (const symbol of symbols) {
            const row = bySymbol.get(symbol)
            const lastPrice = numberOrNull(row?.lastPrice)
            const hivePrice = symbol === 'SWAP.HIVE'
              ? (lastPrice !== null && lastPrice > 0 ? lastPrice : 1)
              : lastPrice
            if (hivePrice !== null && hivePrice > 0 && this.hiveUsd !== null && this.hiveUsd > 0) {
              next[symbol] = hivePrice * this.hiveUsd
            } else if (this.tokenPrices[symbol] > 0) {
              next[symbol] = this.tokenPrices[symbol]
            }
          }
          this.tokenPrices = next
        } else if (symbols.length) {
          failed = true
          const next = {}
          for (const symbol of symbols) {
            if (this.tokenPrices[symbol] > 0) next[symbol] = this.tokenPrices[symbol]
          }
          this.tokenPrices = next
        } else {
          this.tokenPrices = {}
        }

        this.dataError = failed ? this.$t('priceAlertCenter.dataError') : ''
        this.lastChecked = Date.now()
        this.checkAlerts()
      } catch {
        this.dataError = this.$t('priceAlertCenter.dataError')
      } finally {
        this.refreshing = false
        this.checking = false
      }
    },
    snapshot () {
      return {
        hiveUsd: this.hiveUsd,
        hbdUsd: this.hbdUsd,
        tokens: { ...this.tokenPrices }
      }
    },
    checkAlerts () {
      const rules = this.state.rules.filter(rule => EXTERNAL_ALERT_KINDS.includes(rule.kind))
      if (!rules.length) return
      const result = evaluateAlertRules(rules, this.snapshot())
      if (!result.triggered.length) return
      const outcome = recordTriggeredAlerts(undefined, result.triggered, { source: 'alert-center' })
      this.state = outcome.state
      this.showClaimed(outcome.claimed)
    },
    showClaimed (claimed) {
      if (!claimed?.length) return
      for (const event of claimed) {
        this.$q?.notify({
          message: event.message,
          caption: this.$t('priceAlertCenter.notifyCaption'),
          color: 'primary',
          textColor: 'black',
          icon: 'notifications_active',
          position: 'top',
          timeout: 8000
        })
        if (this.notificationsActive) {
          notifyBrowserAlert(event.message, {
            title: this.$t('priceAlertCenter.notifyTitle'),
            tag: event.eventId
          })
        }
      }
    },
    async addRule () {
      if (!this.canAdd) return
      const input = {
        kind: this.newKind,
        direction: this.newDirection,
        target: Number(this.newTarget)
      }
      if (this.newKind === 'he-token') input.symbol = this.normalizedSymbol
      const rule = createAlertRule(input)
      if (!rule) return
      this.state = addAlertRule(undefined, rule)
      this.newTarget = ''
      this.checkAlerts()
      if (rule.kind === 'he-token') await this.refresh()
    },
    removeRule (id) {
      this.state = removeAlertRule(undefined, id)
    },
    clearHistory () {
      this.state = clearAlertHistory(undefined)
    },
    async toggleNotifications () {
      if (this.notificationsActive) {
        this.state = setAlertNotificationsEnabled(undefined, false)
        return
      }
      if (typeof Notification === 'undefined') {
        this.refreshNotificationPermission()
        return
      }
      let permission = Notification.permission || 'default'
      if (permission === 'default' && typeof Notification.requestPermission === 'function') {
        try {
          permission = await Notification.requestPermission()
        } catch {
          permission = 'denied'
        }
      }
      this.notificationPermission = permission || 'default'
      if (this.notificationPermission === 'granted') {
        this.state = setAlertNotificationsEnabled(undefined, true)
      } else {
        this.state = setAlertNotificationsEnabled(undefined, false)
      }
    }
  }
}
</script>

<style scoped>
.alert-center__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 1rem 1rem;
}

.alert-center__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.alert-center__snapshot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.55rem 1rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.alert-center__quote {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35rem;
  font-variant-numeric: tabular-nums;
}

.alert-center__quote-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.alert-center__checked {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.alert-center__error {
  flex-basis: 100%;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.alert-center__form {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.alert-center__types,
.alert-center__direction {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.alert-center__types {
  align-self: flex-start;
  flex-wrap: wrap;
}

.alert-center__types button,
.alert-center__direction button {
  flex: 1;
  padding: 0.24rem 0.55rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.alert-center__types button.is-active,
.alert-center__direction button.is-active {
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  color: var(--c-text);
}

.alert-center__row {
  display: flex;
  align-items: flex-end;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.alert-center__direction {
  min-width: 128px;
}

.alert-center__field {
  display: flex;
  flex: 1 1 170px;
  flex-direction: column;
  gap: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.alert-center__field--symbol {
  flex: 0 1 130px;
}

.alert-center__field input {
  width: 100%;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.alert-center__field input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.alert-center__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.alert-center__form-foot {
  display: flex;
  justify-content: flex-end;
}

.alert-center__block {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.alert-center__block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.alert-center__block-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.alert-center__count {
  display: inline-block;
  min-width: 1.25rem;
  margin-left: 0.25rem;
  padding: 0 0.3rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.alert-center__list,
.alert-center__history {
  margin: 0;
  padding: 0;
  list-style: none;
}

.alert-center__rule {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.45rem 0;
  border-top: 1px solid var(--border-subtle);
}

.alert-center__rule-copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.alert-center__rule-label {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.alert-center__rule-kind {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.alert-center__remove {
  flex: none;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.alert-center__remove:hover {
  border-color: var(--c-negative);
  color: var(--c-negative);
}

.alert-center__history-item {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  padding: 0.45rem 0;
  border-top: 1px solid var(--border-subtle);
}

.alert-center__history-message {
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.alert-center__history-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.7rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.alert-center__empty {
  margin: 0;
  padding: 0.4rem 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.alert-center__notifications {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-subtle);
}

.alert-center__notify-copy {
  flex: 1 1 260px;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.alert-center__notify-copy strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.alert-center__notify-copy p {
  margin: 0.15rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
