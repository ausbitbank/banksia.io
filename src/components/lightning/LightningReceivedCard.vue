<template>
  <q-card v-if="count" flat bordered class="home-card home-panel lightning-received">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">Lightning</div>
        <h2 class="home-panel__title">{{ $t('lightningReceivedCard.title') }}</h2>
      </div>
      <q-badge color="amber-9" text-color="black">{{ $t('lightningReceivedCard.paymentCount', { count }) }}</q-badge>
    </q-card-section>

    <div class="lightning-received__body">
      <div class="lightning-received__total">+{{ formatSats(sats) }}</div>
      <dl class="lightning-received__list">
        <div>
          <dt>{{ $t('lightningReceivedCard.bridgeFees') }}</dt>
          <dd>{{ fees ? formatSats(fees) : '—' }}</dd>
        </div>
        <div>
          <dt>{{ $t('lightningReceivedCard.lastDays', { count: stats.windowDays }) }}</dt>
          <dd>{{ windowLabel }}</dd>
        </div>
        <div>
          <dt>{{ $t('lightningReceivedCard.largest') }}</dt>
          <dd>{{ largestLabel }}</dd>
        </div>
        <div>
          <dt>{{ $t('lightningReceivedCard.latest') }}</dt>
          <dd>{{ latestLabel }}</dd>
        </div>
      </dl>
      <p class="lightning-received__note">
        {{ $t('lightningReceivedCard.note') }}
      </p>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ $t('lightningReceivedCard.settledOnHive') }}</span>
      <router-link to="/lightning">{{ $t('lightningReceivedCard.openLightning') }}</router-link>
    </q-card-section>
  </q-card>
</template>

<script>
import { formatSats } from 'src/services/lightning'
import { formatDate } from 'src/i18n'
import { lightningReceivedStats } from 'src/services/lightningStats'

export default {
  name: 'LightningReceivedCard',
  props: {
    entries: { type: Array, default: () => [] },
    username: { type: String, required: true }
  },
  computed: {
    stats () {
      return lightningReceivedStats(this.entries, this.username)
    },
    count () {
      return this.stats.count
    },
    sats () {
      return this.stats.sats
    },
    fees () {
      return this.stats.fees
    },
    windowLabel () {
      return this.stats.windowCount ? formatSats(this.stats.windowSats) : '—'
    },
    largestLabel () {
      return this.stats.largestSats ? formatSats(this.stats.largestSats) : '—'
    },
    latestLabel () {
      if (!this.stats.latest) return '—'
      const date = new Date(this.stats.latest)
      return Number.isNaN(date.getTime()) ? this.stats.latest : formatDate(date, {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    }
  },
  methods: {
    formatSats
  }
}
</script>

<style scoped>
.lightning-received__body {
  padding: 0.75rem 1rem 0.8rem;
}

.lightning-received__total {
  color: var(--c-positive);
  font-size: var(--fs-lg);
  font-weight: 700;
}

.lightning-received__list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 0.4rem;
  margin: 0.5rem 0 0;
}

.lightning-received__list > div {
  padding-top: 0.35rem;
  border-top: 1px solid var(--border-subtle);
}

.lightning-received__list dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.lightning-received__list dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.lightning-received__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}
</style>
