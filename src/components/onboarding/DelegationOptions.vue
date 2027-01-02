<template>
  <section class="delegation" aria-labelledby="delegation-title">
    <div class="delegation__head">
      <div>
        <div class="delegation__eyebrow">{{ $t('delegationOptions.eyebrow') }}</div>
        <h3 id="delegation-title" class="delegation__title">{{ $t('delegationOptions.title') }}</h3>
      </div>
      <q-icon name="volunteer_activism" size="22px" aria-hidden="true" />
    </div>
    <p class="delegation__copy">
      {{ $t('delegationOptions.copy') }}
    </p>

    <div class="delegation__row">
      <q-toggle
        :model-value="value.rcEnabled"
        :label="$t('delegationOptions.delegateRc')"
        @update:model-value="set('rcEnabled', $event)"
      />
      <q-input
        v-if="value.rcEnabled"
        :model-value="value.rcAmount"
        class="delegation__amount"
        type="number"
        inputmode="decimal"
        min="0"
        max="1000"
        step="0.5"
        dense
        outlined
        :suffix="$t('delegationOptions.rcSuffix')"
        :aria-label="$t('delegationOptions.rcAria')"
        @update:model-value="setNumber('rcAmount', $event)"
      />
    </div>

    <div class="delegation__row">
      <q-toggle
        :model-value="value.hpEnabled"
        :label="$t('delegationOptions.delegateHp')"
        @update:model-value="set('hpEnabled', $event)"
      />
      <q-input
        v-if="value.hpEnabled"
        :model-value="value.hpAmount"
        class="delegation__amount"
        type="number"
        inputmode="decimal"
        min="0"
        step="1"
        dense
        outlined
        suffix="HP"
        :aria-label="$t('delegationOptions.hpAria')"
        @update:model-value="setNumber('hpAmount', $event)"
      />
    </div>

    <p v-if="value.hpEnabled" class="delegation__note">
      {{ $t('delegationOptions.hpNote') }}
    </p>
  </section>
</template>

<script>
export default {
  name: 'DelegationOptions',
  props: {
    modelValue: { type: Object, default: () => ({}) }
  },
  emits: ['update:modelValue'],
  computed: {
    value () {
      return {
        rcEnabled: false,
        rcAmount: 5,
        hpEnabled: false,
        hpAmount: 5,
        ...(this.modelValue || {})
      }
    }
  },
  methods: {
    set (key, value) {
      this.$emit('update:modelValue', { ...this.value, [key]: value })
    },
    setNumber (key, value) {
      const number = Number(value)
      this.set(key, Number.isFinite(number) ? number : 0)
    }
  }
}
</script>

<style scoped>
.delegation {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
}

.delegation__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.delegation__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.delegation__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.delegation__copy,
.delegation__note {
  margin: var(--space-2) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.delegation__note {
  color: var(--c-text-faint);
}

.delegation__row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.delegation__amount {
  max-width: 190px;
}
</style>
