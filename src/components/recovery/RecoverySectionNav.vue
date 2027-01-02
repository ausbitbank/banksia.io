<template>
  <div class="recovery-nav">
    <q-tabs
      :model-value="modelValue"
      dense
      no-caps
      align="left"
      class="recovery-nav__tabs"
      active-color="primary"
      indicator-color="primary"
      @update:model-value="$emit('update:modelValue', $event)"
    >
      <q-tab
        v-for="item in tabs"
        :key="item.id"
        :name="item.id"
        class="recovery-nav__tab"
      >
        <span>{{ item.label }}</span>
        <span
          v-if="alertFor(item.id).critical"
          class="recovery-nav__dot recovery-nav__dot--critical"
          role="img"
          :aria-label="$t('recoverySectionNav.criticalSignals', { count: alertFor(item.id).critical })"
        />
        <span
          v-else-if="alertFor(item.id).warning"
          class="recovery-nav__dot recovery-nav__dot--warning"
          role="img"
          :aria-label="$t('recoverySectionNav.warningSignals', { count: alertFor(item.id).warning })"
        />
      </q-tab>
    </q-tabs>
    <span class="recovery-nav__mode">{{ $t('recoverySectionNav.modeView', { mode: modeLabel }) }}</span>
  </div>
</template>

<script>
import { RECOVERY_CONSOLE_TABS, recoveryModeLabel } from 'src/services/recovery/recoveryConsole'

export default {
  name: 'RecoverySectionNav',
  props: {
    modelValue: { type: String, default: 'overview' },
    alerts: { type: Object, default: () => ({}) },
    mode: { type: String, default: 'checkup' }
  },
  emits: ['update:modelValue'],
  computed: {
    tabs () {
      return RECOVERY_CONSOLE_TABS
    },
    modeLabel () {
      return recoveryModeLabel(this.mode)
    }
  },
  methods: {
    alertFor (tab) {
      return this.alerts?.[tab] || { critical: 0, warning: 0 }
    }
  }
}
</script>

<style scoped>
.recovery-nav {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.recovery-nav__tabs {
  min-width: 0;
  flex: 1;
  color: var(--c-text-muted);
}

.recovery-nav__tab {
  min-height: 40px;
  gap: 0.35rem;
}

.recovery-nav__dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}

.recovery-nav__dot--critical {
  background: var(--c-negative);
}

.recovery-nav__dot--warning {
  background: var(--c-warning);
}

.recovery-nav__mode {
  flex: none;
  padding-bottom: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

@media (max-width: 599px) {
  .recovery-nav__mode {
    display: none;
  }
}
</style>
