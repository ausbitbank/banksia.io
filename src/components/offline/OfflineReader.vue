<template>
  <q-dialog :model-value="modelValue" @update:model-value="onDialog" :aria-label="$t('offlineReader.dialogAria')">
    <q-card class="offline-reader" role="document">
      <q-card-section class="offline-reader__head">
        <div class="home-eyebrow">{{ $t('offlineReader.eyebrow') }}</div>
        <div class="offline-reader__heading">
          <h2 class="offline-reader__title">{{ record?.title || $t('offlineReader.untitled') }}</h2>
          <q-btn
            flat
            dense
            round
            icon="close"
            :aria-label="$t('offlineReader.closeAria')"
            :title="$t('common.close')"
            @click="close"
          />
        </div>
        <div v-if="record" class="offline-reader__meta">
          <span>@{{ record.author }}</span>
          <template v-if="record.community">
            <span aria-hidden="true">·</span>
            <span>{{ record.community }}</span>
          </template>
          <span aria-hidden="true">·</span>
          <span>{{ $t('offlineReader.saved', { time: savedLabel }) }}</span>
          <template v-if="refreshedLabel">
            <span aria-hidden="true">·</span>
            <span>{{ $t('offlineReader.refreshed', { time: refreshedLabel }) }}</span>
          </template>
        </div>
        <p class="offline-reader__notice">
          <q-icon name="offline_pin" size="16px" aria-hidden="true" />
          {{ $t('offlineReader.notice') }}
        </p>
      </q-card-section>

      <q-separator />

      <q-card-section
        class="offline-reader__body"
        tabindex="0"
        :aria-label="$t('offlineReader.contentAria')"
      >
        <div
          v-if="record"
          class="postbody offline-reader__content"
          dir="auto"
          v-html="renderedHtml"
        />
        <p v-else class="offline-reader__missing">{{ $t('offlineReader.missing') }}</p>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right" class="offline-reader__actions">
        <slot name="actions" :record="record" />
        <q-btn flat no-caps :label="$t('common.close')" @click="close" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { t } from 'src/i18n'
import { sanitizeRichHtml } from 'src/utils/safeRichHtml'
import { trustedHtml } from 'src/utils/trustedHtml'

export default {
  name: 'OfflineReader',
  props: {
    modelValue: { type: Boolean, default: false },
    record: { type: Object, default: null }
  },
  emits: ['update:modelValue'],
  computed: {
    renderedHtml () {
      const html = typeof this.record?.bodyHtml === 'string' ? this.record.bodyHtml : ''
      return trustedHtml(sanitizeRichHtml(html))
    },
    savedLabel () {
      return this.record?.savedAt ? dayjs(this.record.savedAt).fromNow() : t('offlineReader.recently')
    },
    refreshedLabel () {
      const record = this.record
      if (!record || !record.updatedAt || record.updatedAt <= (record.savedAt || 0)) return ''
      return dayjs(record.updatedAt).fromNow()
    }
  },
  methods: {
    onDialog (value) {
      this.$emit('update:modelValue', value)
    },
    close () {
      this.$emit('update:modelValue', false)
    }
  }
}
</script>

<style scoped>
.offline-reader {
  display: flex;
  flex-direction: column;
  width: min(860px, 94vw);
  max-height: 88vh;
  background: var(--c-surface-1);
}

.offline-reader__head {
  flex: 0 0 auto;
}

.offline-reader__heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.offline-reader__title {
  margin: 0.15rem 0 0;
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.offline-reader__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: var(--space-1);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.offline-reader__notice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: var(--space-2) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.offline-reader__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-top: var(--space-3);
  padding-bottom: var(--space-3);
}

.offline-reader__content {
  max-width: 100%;
  overflow-wrap: anywhere;
}

.offline-reader__missing {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.offline-reader__actions {
  flex: 0 0 auto;
  gap: var(--space-1);
}

@media (max-width: 599px) {
  .offline-reader {
    width: 100vw;
    max-width: 100vw;
    max-height: 100vh;
    height: 100%;
    border-radius: 0;
  }
}
</style>
