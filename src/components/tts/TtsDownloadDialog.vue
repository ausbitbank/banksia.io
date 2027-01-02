<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="onDialog"
  >
    <q-card class="tts-download" role="document" aria-labelledby="tts-download-title">
      <q-card-section class="tts-download__body">
        <div class="tts-download__eyebrow">{{ $t('ttsDownloadDialog.eyebrow') }}</div>
        <h2 id="tts-download-title" class="tts-download__title">{{ provider.label }}</h2>
        <p class="tts-download__description">{{ provider.description }}</p>

        <dl class="tts-download__facts">
          <div>
            <dt>{{ $t('ttsDownloadDialog.download') }}</dt>
            <dd>{{ downloadSize }}</dd>
          </div>
          <div>
            <dt>{{ $t('ttsDownloadDialog.languages') }}</dt>
            <dd>{{ languageSummary }}</dd>
          </div>
          <div>
            <dt>{{ $t('ttsDownloadDialog.licence') }}</dt>
            <dd>{{ provider.licence }}</dd>
          </div>
          <div>
            <dt>{{ $t('ttsDownloadDialog.source') }}</dt>
            <dd class="tts-download__mono">{{ sourceLabel }}</dd>
          </div>
        </dl>

        <p class="tts-download__privacy">
          <q-icon name="lock" size="15px" aria-hidden="true" />
          {{ $t('ttsDownloadDialog.privacy') }}
        </p>
        <p v-if="provider.attribution" class="tts-download__attribution">{{ provider.attribution }}</p>
        <p v-if="storageLabel" class="tts-download__storage">{{ storageLabel }}</p>

        <p v-if="saveData && !allowMetered" class="tts-download__warning" role="alert">
          {{ $t('ttsDownloadDialog.dataSaverWarning') }}
        </p>
        <q-checkbox
          v-if="saveData && !installed?.installed"
          v-model="allowMetered"
          dense
          class="tts-download__metered"
          :label="$t('ttsDownloadDialog.downloadAnyway')"
        />

        <div v-if="installed?.installed" class="tts-download__ready">
          <div class="tts-download__ready-line">
            <q-icon name="check_circle" size="18px" aria-hidden="true" />
            <span>{{ $t('ttsDownloadDialog.ready') }}</span>
          </div>
          <div class="tts-download__ready-actions">
            <q-btn flat dense no-caps :label="$t('ttsDownloadDialog.done')" @click="close" />
            <q-btn flat dense no-caps color="negative" :label="$t('ttsDownloadDialog.remove')" @click="remove" />
          </div>
        </div>

        <div v-else class="tts-download__actions">
          <div
            v-if="downloading"
            class="tts-download__progress"
            role="progressbar"
            :aria-valuenow="progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="$t('ttsDownloadDialog.downloadingAria', { label: provider.label })"
          >
            <span :style="{ width: progress + '%' }"></span>
          </div>
          <p class="tts-download__status" role="status" aria-live="polite">{{ statusText }}</p>
          <div class="tts-download__buttons">
            <q-btn
              v-if="downloading"
              flat
              no-caps
              :label="$t('ttsDownloadDialog.cancel')"
              @click="cancel"
            />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              :label="$t('ttsDownloadDialog.downloadSize', { size: downloadSize })"
              :disable="saveData && !allowMetered"
              @click="start"
            />
          </div>
        </div>

        <p v-if="error" class="tts-download__error" role="alert">{{ error }}</p>
        <div v-if="error" class="tts-download__buttons">
          <q-btn flat no-caps :label="$t('ttsDownloadDialog.repairStorage')" @click="repairStorage" />
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { t } from 'src/i18n'
import { formatBytes, ttsProvider, ttsQuality } from 'src/services/tts/registry'
import { getModelManifest, manifestTotalBytes } from 'src/services/tts/modelManifests'
import { ttsDownloadProgressLabel } from 'src/services/tts/modelManager'
import { ttsController, ttsState } from 'src/services/tts/controller'
import { TTS_ERRORS } from 'src/services/tts/errors'

export default {
  name: 'TtsDownloadDialog',
  props: {
    modelValue: { type: Boolean, default: false },
    providerId: { type: String, default: 'system' },
    quality: { type: String, default: 'balanced' }
  },
  emits: ['update:modelValue', 'downloaded', 'removed'],
  data () {
    return {
      progress: 0,
      statusText: '',
      error: '',
      downloading: false,
      allowMetered: false,
      abortController: null,
      storageUsage: null
    }
  },
  computed: {
    provider () {
      return ttsProvider(this.providerId)
    },
    manifest () {
      const quality = ttsQuality(this.providerId, this.quality)
      return quality.manifestId ? getModelManifest(quality.manifestId) : null
    },
    downloadSize () {
      return this.manifest ? formatBytes(manifestTotalBytes(this.manifest)) : '0 MB'
    },
    installed () {
      return this.manifest ? ttsState.installed[this.manifest.id] : null
    },
    storageLabel () {
      if (!this.storageUsage?.usage) return ''
      const usage = formatBytes(this.storageUsage.usage)
      const quota = this.storageUsage.quota ? formatBytes(this.storageUsage.quota) : ''
      return quota
        ? t('ttsDownloadDialog.storageUsedOf', { usage, quota })
        : t('ttsDownloadDialog.storageUsed', { usage })
    },
    sourceLabel () {
      if (this.manifest) return this.manifest.repo + '@' + this.manifest.revision.slice(0, 7)
      return this.provider.source + '@' + String(this.provider.revision || '').slice(0, 7)
    },
    languageSummary () {
      if (this.provider.id === 'pocket-100m') {
        return ttsQuality(this.providerId, this.quality).label
      }
      const languages = this.provider.languages || []
      if (languages.length <= 4) return languages.join(', ')
      return t('ttsDownloadDialog.languageSummary', { count: languages.length, languages: languages.slice(0, 4).join(', ') })
    },
    saveData () {
      try {
        return Boolean(navigator.connection?.saveData)
      } catch {
        return false
      }
    }
  },
  watch: {
    modelValue (open) {
      if (open) {
        this.progress = 0
        this.error = ''
        this.statusText = this.installed?.installed ? t('ttsDownloadDialog.readyDone') : ''
        this.downloading = false
        ttsController.checkInstalled(this.providerId, this.quality)
        ttsController.storageUsage().then(usage => { this.storageUsage = usage }).catch(() => {})
      }
    }
  },
  beforeUnmount () {
    this.abortController?.abort()
  },
  methods: {
    onDialog (open) {
      if (!open) this.cancel()
      this.$emit('update:modelValue', open)
    },
    close () {
      this.$emit('update:modelValue', false)
    },
    cancel () {
      if (this.downloading) {
        this.abortController?.abort()
        this.downloading = false
        this.statusText = t('ttsDownloadDialog.cancelled')
      }
    },
    async start () {
      if (!this.manifest || this.downloading) return
      this.error = ''
      this.downloading = true
      this.progress = 0
      this.statusText = t('ttsDownloadDialog.starting')
      this.abortController = new AbortController()
      try {
        await ttsController.download({
          providerId: this.providerId,
          quality: this.quality,
          signal: this.abortController.signal,
          allowMetered: this.allowMetered,
          onProgress: progress => {
            this.progress = progress.percent || 0
            this.statusText = ttsDownloadProgressLabel(progress)
          }
        })
        this.statusText = t('ttsDownloadDialog.readyDone')
        this.$emit('downloaded')
      } catch (error) {
        if (error?.code === TTS_ERRORS.CANCELLED) {
          this.statusText = t('ttsDownloadDialog.cancelled')
          this.progress = 0
        } else if (error?.code === TTS_ERRORS.SAVE_DATA) {
          this.error = error.message
        } else {
          this.error = error?.message || t('ttsDownloadDialog.failed')
          this.statusText = ''
        }
      } finally {
        this.downloading = false
        this.abortController = null
      }
    },
    async remove () {
      this.error = ''
      try {
        await ttsController.remove({ providerId: this.providerId, quality: this.quality })
        this.storageUsage = await ttsController.storageUsage()
        this.statusText = t('ttsDownloadDialog.removed')
        this.$emit('removed')
      } catch (error) {
        this.error = error?.message || t('ttsDownloadDialog.removeFailed')
      }
    },
    repairStorage () {
      this.$q.dialog({
        title: t('ttsDownloadDialog.repairDialogTitle'),
        message: t('ttsDownloadDialog.repairDialogMessage'),
        cancel: true,
        persistent: true
      }).onOk(async () => {
        try {
          await ttsController.repairStorage()
          this.error = ''
          this.statusText = t('ttsDownloadDialog.repairedReloading')
          this.$q.notify({
            type: 'positive',
            message: t('ttsDownloadDialog.repaired'),
            caption: t('ttsDownloadDialog.repairedCaption'),
            timeout: 2500
          })
          setTimeout(() => window.location.reload(), 700)
        } catch (error) {
          this.error = error?.message || t('ttsDownloadDialog.repairFailed')
        }
      })
    }
  }
}
</script>

<style scoped>
.tts-download {
  width: min(470px, 94vw);
  max-height: 88vh;
  overflow-y: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
}

.tts-download__body {
  padding: var(--space-4);
}

.tts-download__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.tts-download__title {
  margin: 0.15rem 0 0.25rem;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.tts-download__description {
  margin: 0 0 var(--space-3);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.tts-download__facts {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}

.tts-download__facts > div {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--space-2);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tts-download__facts dt {
  color: var(--c-text-subtle);
  font-weight: 600;
}

.tts-download__facts dd {
  margin: 0;
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.tts-download__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.tts-download__privacy {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: var(--space-2) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tts-download__storage {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tts-download__attribution {
  margin: 0.25rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tts-download__warning {
  margin: var(--space-2) 0 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.tts-download__metered {
  margin-top: 0.15rem;
  font-size: var(--fs-2xs);
}

.tts-download__ready {
  margin-top: var(--space-3);
}

.tts-download__ready-line {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-positive);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.tts-download__ready-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.tts-download__actions {
  margin-top: var(--space-3);
}

.tts-download__progress {
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 9%, transparent);
}

.tts-download__progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--c-link);
  transition: width 0.15s linear;
}

.tts-download__status {
  min-height: 1.2em;
  margin: 0.4rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.tts-download__buttons {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.tts-download__error {
  margin: var(--space-2) 0 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}
</style>
