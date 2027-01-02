<template>
  <span class="sats-zap">
    <q-btn
      flat
      no-caps
      class="sats-zap__btn"
      :class="{ 'sats-zap__btn--compact': compact }"
      icon="bolt"
      :label="$t('satsZapButton.zap')"
      :aria-label="$t('satsZapButton.ariaLabel')"
      :title="$t('satsZapButton.title')"
      @click="open = true"
    />
    <lightning-receive-dialog
      v-if="open"
      v-model="open"
      :account="account"
      intent="zap"
      default-currency="sats"
      :default-amount="1000"
      default-receive-currency="hbd"
      :presets="[1000, 5000, 10000, 21000]"
      :default-note="note"
      @paid="$emit('paid', $event)"
    />
  </span>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'

export default {
  name: 'SatsZapButton',
  components: {
    LightningReceiveDialog: defineAsyncComponent(() => import('components/lightning/LightningReceiveDialog.vue'))
  },
  props: {
    account: { type: String, required: true },
    permlink: { type: String, default: '' },
    compact: { type: Boolean, default: false }
  },
  emits: ['paid'],
  data () {
    return { open: false }
  },
  computed: {
    note () {
      const reference = String(this.permlink || '').slice(0, 48)
      return [t('satsZapButton.zap'), reference, 'banksia.io'].filter(Boolean).join(' · ')
    }
  }
}
</script>

<style scoped>
.sats-zap .sats-zap__btn.q-btn {
  gap: 0.35rem;
  width: 100%;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--c-warning) 40%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.sats-zap .sats-zap__btn.q-btn:hover {
  border-color: color-mix(in srgb, var(--c-warning) 70%, transparent);
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
  color: var(--c-warning-soft);
}

.sats-zap .sats-zap__btn--compact.q-btn {
  width: auto;
  min-height: 30px;
  padding: 0 10px;
  font-size: var(--fs-2xs);
}
</style>
