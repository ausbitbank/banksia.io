<template>
  <q-dialog :model-value="modelValue" @update:model-value="onDialog">
    <q-card class="dictation-download" role="document" aria-labelledby="dictation-download-title">
      <q-card-section class="dictation-download__body">
        <div class="dictation-download__eyebrow">Local dictation</div>
        <h2 id="dictation-download-title" class="dictation-download__title">{{ manifest.label }}</h2>
        <p class="dictation-download__description">
          A quantised multilingual speech model that turns your voice into text in this tab.
          Nothing is uploaded and the recording is discarded after transcription.
        </p>

        <dl class="dictation-download__facts">
          <div>
            <dt>Download</dt>
            <dd>{{ downloadSize }}</dd>
          </div>
          <div>
            <dt>Language</dt>
            <dd>
              <select
                class="dictation-download__language"
                :value="dictationState.language"
                aria-label="Dictation language"
                @change="dictationController.setLanguage($event.target.value)"
              >
                <option v-for="language in languages" :key="language.value" :value="language.value">{{ language.label }}</option>
              </select>
            </dd>
          </div>
          <div>
            <dt>Licence</dt>
            <dd>{{ manifest.licence }}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd class="dictation-download__mono">{{ sourceLabel }}</dd>
          </div>
        </dl>

        <p class="dictation-download__privacy">
          <q-icon name="lock" size="15px" aria-hidden="true" />
          Runs locally; your audio and transcript never leave this device.
        </p>
        <p class="dictation-download__note">
          The 2 MB Silero voice detector is already included with the app.
        </p>
        <p class="dictation-download__note">
          Whisper transcribes the language selected above; detection is not automatic.
        </p>
        <p v-if="manifest.attribution" class="dictation-download__attribution">{{ manifest.attribution }}</p>
        <p v-if="storageLabel" class="dictation-download__storage">{{ storageLabel }}</p>

        <p v-if="saveData && !allowMetered" class="dictation-download__warning" role="alert">
          Data Saver is on. Downloading a speech model can use mobile data.
        </p>
        <q-checkbox
          v-if="saveData && !installed?.installed"
          v-model="allowMetered"
          dense
          class="dictation-download__metered"
          label="Download anyway"
        />

        <div v-if="installed?.installed" class="dictation-download__ready">
          <div class="dictation-download__ready-line">
            <q-icon name="check_circle" size="18px" aria-hidden="true" />
            <span>Downloaded and ready</span>
          </div>
          <div class="dictation-download__ready-actions">
            <q-btn flat dense no-caps label="Done" @click="close" />
            <q-btn flat dense no-caps color="negative" label="Remove" @click="remove" />
          </div>
        </div>

        <div v-else class="dictation-download__actions">
          <div
            v-if="downloading"
            class="dictation-download__progress"
            role="progressbar"
            :aria-valuenow="progress"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="Downloading the dictation model"
          >
            <span :style="{ width: progress + '%' }"></span>
          </div>
          <p class="dictation-download__status" role="status" aria-live="polite">{{ statusText }}</p>
          <div class="dictation-download__buttons">
            <q-btn v-if="downloading" flat no-caps label="Cancel" @click="cancel" />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              :label="'Download ' + downloadSize"
              :disable="saveData && !allowMetered"
              @click="start"
            />
          </div>
        </div>

        <p v-if="error" class="dictation-download__error" role="alert">{{ error }}</p>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { formatBytes } from 'src/services/tts/registry'
import { TTS_ERRORS } from 'src/services/tts/errors'
import { DICTATION_MODEL, dictationTotalBytes } from 'src/services/dictation/modelManifests'
import { DICTATION_LANGUAGES } from 'src/services/dictation/languages'
import { dictationController, dictationState } from 'src/services/dictation/controller'

export default {
  name: 'DictationDownloadDialog',
  props: {
    modelValue: { type: Boolean, default: false }
  },
  emits: ['update:modelValue', 'downloaded', 'removed'],
  data () {
    return {
      dictationState,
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
    manifest () {
      return DICTATION_MODEL
    },
    languages () {
      return DICTATION_LANGUAGES
    },
    downloadSize () {
      return formatBytes(dictationTotalBytes())
    },
    installed () {
      return dictationState.installed
    },
    sourceLabel () {
      return this.manifest.repo + '@' + this.manifest.revision.slice(0, 7)
    },
    storageLabel () {
      if (!this.storageUsage?.usage) return ''
      const usage = formatBytes(this.storageUsage.usage)
      const quota = this.storageUsage.quota ? formatBytes(this.storageUsage.quota) : ''
      return 'Browser storage used: ' + usage + (quota ? ' of ' + quota : '')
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
      if (!open) return
      this.progress = 0
      this.error = ''
      this.downloading = false
      this.statusText = this.installed?.installed ? 'Downloaded and ready.' : ''
      dictationController.refreshInstalled().catch(() => {})
      dictationController.storageUsage().then(usage => { this.storageUsage = usage }).catch(() => {})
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
        this.statusText = 'Download cancelled.'
      }
    },
    async start () {
      if (this.downloading) return
      this.error = ''
      this.downloading = true
      this.progress = 0
      this.statusText = 'Starting download…'
      this.abortController = new AbortController()
      try {
        await dictationController.download({
          signal: this.abortController.signal,
          allowMetered: this.allowMetered,
          onProgress: progress => {
            this.progress = progress.percent || 0
            this.statusText = progress.phase === 'done'
              ? 'Downloaded and verified.'
              : 'Downloading ' + progress.file + '…'
          }
        })
        this.statusText = 'Downloaded and ready.'
        this.$emit('downloaded')
      } catch (error) {
        if (error?.code === TTS_ERRORS.CANCELLED) {
          this.statusText = 'Download cancelled.'
          this.progress = 0
        } else if (error?.code === TTS_ERRORS.SAVE_DATA) {
          this.error = error.message
        } else {
          this.error = error?.message || 'The download failed.'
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
        await dictationController.remove()
        this.storageUsage = await dictationController.storageUsage()
        this.statusText = 'Removed.'
        this.$emit('removed')
      } catch (error) {
        this.error = error?.message || 'The model could not be removed.'
      }
    }
  }
}
</script>

<style scoped>
.dictation-download {
  width: min(470px, 94vw);
  max-height: 88vh;
  overflow-y: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
}

.dictation-download__body {
  padding: var(--space-4);
}

.dictation-download__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.dictation-download__title {
  margin: 0.15rem 0 0.25rem;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.dictation-download__description {
  margin: 0 0 var(--space-3);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.dictation-download__facts {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}

.dictation-download__facts > div {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--space-2);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dictation-download__facts dt {
  color: var(--c-text-subtle);
  font-weight: 600;
}

.dictation-download__facts dd {
  margin: 0;
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.dictation-download__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.dictation-download__language {
  max-width: 100%;
  padding: 0.15rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: var(--c-surface-1);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-2xs);
}

.dictation-download__privacy {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: var(--space-2) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dictation-download__note,
.dictation-download__storage,
.dictation-download__attribution {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dictation-download__warning {
  margin: var(--space-2) 0 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dictation-download__metered {
  margin-top: 0.15rem;
  font-size: var(--fs-2xs);
}

.dictation-download__ready {
  margin-top: var(--space-3);
}

.dictation-download__ready-line {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-positive);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.dictation-download__ready-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.dictation-download__actions {
  margin-top: var(--space-3);
}

.dictation-download__progress {
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 9%, transparent);
}

.dictation-download__progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--c-link);
  transition: width 0.15s linear;
}

.dictation-download__status {
  min-height: 1.2em;
  margin: 0.4rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dictation-download__buttons {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.dictation-download__error {
  margin: var(--space-2) 0 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}
</style>
