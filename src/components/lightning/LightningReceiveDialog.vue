<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    @show="openForm"
    @hide="stopForm"
  >
    <lightning-receive-form
      ref="form"
      :account="account"
      :default-currency="defaultCurrency"
      :default-amount="defaultAmount"
      :default-receive-currency="defaultReceiveCurrency"
      :default-note="defaultNote"
      :intent="intent"
      :presets="presets"
      @close="$emit('update:modelValue', false)"
      @paid="$emit('paid', $event)"
    />
  </q-dialog>
</template>

<script>
import LightningReceiveForm from 'components/lightning/LightningReceiveForm.vue'
import { t } from 'src/i18n'

export default {
  name: 'LightningReceiveDialog',
  components: { LightningReceiveForm },
  props: {
    modelValue: { type: Boolean, default: false },
    account: { type: String, required: true },
    defaultCurrency: { type: String, default: 'hbd' },
    defaultAmount: { type: [Number, String], default: null },
    defaultReceiveCurrency: { type: String, default: '' },
    defaultNote: { type: String, default: () => t('lightningReceiveDialog.defaultNote') },
    intent: { type: String, default: 'receive' },
    presets: { type: Array, default: () => [] }
  },
  emits: ['update:modelValue', 'paid'],
  methods: {
    openForm () {
      this.$nextTick(() => {
        if (this.$refs.form) this.$refs.form.open()
      })
    },
    stopForm () {
      if (this.$refs.form) this.$refs.form.stopPolling()
    }
  }
}
</script>
