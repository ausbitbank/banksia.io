<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <q-card class="dw-settings" aria-labelledby="dw-settings-title">
      <q-card-section class="dw-settings__head">
        <div>
          <div class="home-eyebrow">{{ $t('widgetSettingsDialog.eyebrow') }}</div>
          <h2 id="dw-settings-title" class="dw-settings__title">{{ meta.label }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('widgetSettingsDialog.closeAria')" v-close-popup />
      </q-card-section>

      <q-card-section class="dw-settings__body">
        <content-browser-settings
          v-if="widget && widget.type === 'posts'"
          :model-value="draft"
          @update:model-value="draft = $event"
        />

        <template v-else-if="fields.length">
          <div v-for="field in fields" :key="field.key" class="dw-settings__field">
            <template v-if="field.kind === 'toggle'">
              <q-toggle
                v-model="draft[field.key]"
                :label="field.label"
                color="primary"
                dense
              />
              <p v-if="field.hint" class="dw-settings__hint">{{ field.hint }}</p>
            </template>

            <template v-else-if="field.kind === 'number'">
              <q-input
                v-model.number="draft[field.key]"
                type="number"
                dense
                outlined
                :min="field.min"
                :max="field.max"
                :label="field.label"
              />
            </template>

            <template v-else-if="field.kind === 'select'">
              <q-select
                v-model="draft[field.key]"
                :options="field.options"
                emit-value
                map-options
                dense
                outlined
                options-dense
                :label="field.label"
              />
            </template>

            <template v-else-if="field.kind === 'window'">
              <q-select
                v-model="draft[field.key]"
                :options="field.options"
                emit-value
                map-options
                dense
                outlined
                options-dense
                :label="field.label"
              />
            </template>

            <template v-else-if="field.kind === 'amount'">
              <q-input
                v-model.number="draft[field.key]"
                type="number"
                dense
                outlined
                :min="field.min"
                :max="field.max"
                :step="field.step || 1"
                :label="field.label"
              />
              <p v-if="field.hint" class="dw-settings__hint">{{ field.hint }}</p>
            </template>

            <template v-else-if="field.kind === 'list' || field.kind === 'accounts'">
              <q-select
                :model-value="draft[field.key]"
                :options="field.suggestions || []"
                multiple
                use-input
                use-chips
                new-value-mode="add-unique"
                dense
                outlined
                options-dense
                input-debounce="0"
                :label="field.label"
                @update:model-value="setChipValues(field.key, $event)"
              />
              <p v-if="field.hint" class="dw-settings__hint">{{ field.hint }}</p>
            </template>

            <template v-else-if="field.kind === 'currency'">
              <q-select
                v-model="draft[field.key]"
                :options="currencyOptions"
                emit-value
                map-options
                dense
                outlined
                options-dense
                :label="field.label"
              />
            </template>

            <template v-else-if="field.kind === 'coins'">
              <q-select
                :model-value="draft[field.key]"
                :options="coinOptions"
                multiple
                use-input
                use-chips
                new-value-mode="add-unique"
                dense
                outlined
                options-dense
                input-debounce="0"
                :label="field.label"
                :hint="$t('widgetSettingsDialog.coinsHint')"
                @update:model-value="setChipValues(field.key, $event)"
              />
            </template>

            <template v-else-if="field.kind === 'multi'">
              <q-select
                v-model="draft[field.key]"
                :options="field.options"
                emit-value
                map-options
                multiple
                use-chips
                dense
                outlined
                options-dense
                :label="field.label"
              />
              <p v-if="field.hint" class="dw-settings__hint">{{ field.hint }}</p>
            </template>

            <template v-else>
              <q-input
                v-model="draft[field.key]"
                dense
                outlined
                :label="field.label"
                :placeholder="field.placeholder"
              />
              <p v-if="field.hint" class="dw-settings__hint">{{ field.hint }}</p>
            </template>
            <p
              v-if="validation.issues[field.key]"
              class="dw-settings__issue"
              :class="{ 'is-error': validation.issues[field.key].blocking }"
              role="status"
            >{{ validation.issues[field.key].message }}</p>
          </div>
        </template>

        <p v-else class="dw-settings__empty">
          {{ $t('widgetSettingsDialog.empty') }}
        </p>
      </q-card-section>

      <q-card-actions align="right" class="dw-settings__actions">
        <q-btn flat no-caps :label="$t('widgetSettingsDialog.resetDefaults')" @click="restoreDefaults" />
        <q-btn flat no-caps :label="$t('common.cancel')" v-close-popup />
        <q-btn no-caps unelevated color="primary" :label="$t('widgetSettingsDialog.apply')" :disable="validation.blocking" @click="apply" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.dw-settings {
  width: min(440px, 96vw);
  max-width: 96vw;
  background: var(--c-bg-deep);
}

.dw-settings__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
}

.dw-settings__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.dw-settings__body {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  max-height: min(60vh, 520px);
  overflow-y: auto;
}

.dw-settings__field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.dw-settings__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.dw-settings__issue {
  margin: 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.dw-settings__issue.is-error {
  color: var(--c-negative);
}

.dw-settings__empty {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.dw-settings__actions {
  border-top: 1px solid var(--border-subtle);
}
</style>

<script>
import { t } from 'src/i18n'
import ContentBrowserSettings from 'components/dashboard/ContentBrowserSettings.vue'
import { settingsFieldsFor, validateWidgetSettings } from 'src/services/dashboard/dashboardEditing'
import { HOME_MARKET_COIN_SUGGESTIONS, HOME_MARKET_CURRENCIES } from 'src/services/home/homeMarket'
import { defaultSettingsFor, widgetMeta } from 'src/services/dashboard/dashboardLayout'

export default {
  name: 'WidgetSettingsDialog',
  components: { ContentBrowserSettings },
  props: {
    modelValue: { type: Boolean, default: false },
    widget: { type: Object, default: null }
  },
  emits: ['update:modelValue', 'save'],
  data () {
    return {
      draft: {}
    }
  },
  computed: {
    meta () {
      return this.widget ? (widgetMeta(this.widget.type) || { label: this.widget.type }) : { label: t('widgetSettingsDialog.widgetFallback') }
    },
    fields () {
      return this.widget ? settingsFieldsFor(this.widget.type) : []
    },
    validation () {
      if (!this.widget) return { settings: {}, issues: {}, blocking: false }
      return validateWidgetSettings(this.widget.type, this.draft)
    },
    currencyOptions () {
      return HOME_MARKET_CURRENCIES.map(entry => ({
        value: entry.id,
        label: entry.label + ' (' + entry.symbol + ')'
      }))
    },
    coinOptions () {
      return HOME_MARKET_COIN_SUGGESTIONS.map(coin => coin.id)
    }
  },
  watch: {
    widget: {
      immediate: true,
      handler () {
        if (this.modelValue) this.resetDraft()
      }
    },
    modelValue (open) {
      if (open) this.resetDraft()
    }
  },
  methods: {
    resetDraft () {
      if (!this.widget) {
        this.draft = {}
        return
      }
      this.draft = { ...defaultSettingsFor(this.widget.type), ...this.widget.settings }
    },
    restoreDefaults () {
      if (!this.widget) return
      this.draft = defaultSettingsFor(this.widget.type)
    },
    setChipValues (key, value) {
      const items = (Array.isArray(value) ? value : [value])
        .flatMap(entry => String(entry ?? '').split(','))
        .map(entry => entry.trim())
        .filter(Boolean)
      this.draft = { ...this.draft, [key]: [...new Set(items)] }
    },
    apply () {
      if (!this.widget || this.validation.blocking) return
      this.$emit('save', {
        widget: this.widget,
        settings: this.validation.settings
      })
      this.$emit('update:modelValue', false)
    }
  }
}
</script>
