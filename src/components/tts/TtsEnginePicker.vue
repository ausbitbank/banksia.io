<template>
  <section class="tts-picker" :aria-label="$t('ttsEnginePicker.speechEngineAria')">
    <div class="tts-picker__heading">{{ $t('ttsEnginePicker.voiceEngine') }}</div>
    <div class="tts-picker__engines" role="group" :aria-label="$t('ttsEnginePicker.voiceEngine')">
      <div
        v-for="provider in providers"
        :key="provider.id"
        class="tts-engine"
        :class="{ 'is-active': ttsState.providerId === provider.id }"
      >
        <button
          type="button"
          class="tts-engine__select"
          :aria-pressed="ttsState.providerId === provider.id ? 'true' : 'false'"
          @click="selectProvider(provider)"
        >
          <span class="tts-engine__name">{{ provider.label }}</span>
          <span class="tts-engine__meta">{{ engineMeta(provider) }}</span>
          <span class="tts-engine__state">{{ engineState(provider) }}</span>
        </button>
        <div v-if="provider.kind === 'local'" class="tts-engine__actions">
          <button
            v-if="!isInstalled(provider)"
            type="button"
            class="tts-engine__action"
            :aria-label="$t('ttsEnginePicker.downloadProvider', { provider: provider.label })"
            @click="openDownload(provider.id)"
          >{{ $t('ttsEnginePicker.download') }}</button>
          <button
            v-else
            type="button"
            class="tts-engine__action tts-engine__action--danger"
            :aria-label="$t('ttsEnginePicker.removeProvider', { provider: provider.label })"
            @click="remove(provider)"
          >{{ $t('common.remove') }}</button>
        </div>
      </div>
    </div>

    <div v-if="currentProvider.qualities.length > 1" class="tts-picker__row">
      <div class="tts-picker__row-label">{{ qualityRowLabel }}</div>
      <div class="tts-picker__chips" role="group" :aria-label="qualityGroupLabel">
        <button
          v-for="quality in currentProvider.qualities"
          :key="quality.id"
          type="button"
          class="tts-picker__chip"
          :class="{ 'is-active': ttsState.quality === quality.id }"
          :aria-pressed="ttsState.quality === quality.id ? 'true' : 'false'"
          @click="setQuality(quality.id)"
        >{{ quality.label }}</button>
      </div>
      <p v-if="currentQuality?.note" class="tts-picker__hint">{{ currentQuality.note }}</p>
    </div>

    <div class="tts-picker__row">
      <div class="tts-picker__row-label">{{ $t('ttsEnginePicker.speed') }}</div>
      <div class="tts-picker__chips" role="group" :aria-label="$t('ttsEnginePicker.speedAria')">
        <button
          v-for="option in rateOptions"
          :key="option.value"
          type="button"
          class="tts-picker__chip"
          :class="{ 'is-active': ttsState.rate === option.value }"
          :aria-pressed="ttsState.rate === option.value ? 'true' : 'false'"
          @click="ttsController.setRate(option.value)"
        >{{ option.label }}</button>
      </div>
    </div>

    <div class="tts-picker__row">
      <label class="tts-picker__row-label" for="tts-voice-select">{{ $t('ttsEnginePicker.voice') }}</label>
      <select
        id="tts-voice-select"
        class="tts-picker__select"
        :value="ttsState.voice"
        :disabled="!ttsState.voices.length"
        @change="ttsController.setVoice($event.target.value)"
      >
        <option v-if="ttsState.providerId === 'system'" value="">{{ $t('ttsEnginePicker.systemDefault') }}</option>
        <option v-for="voice in ttsState.voices" :key="voice.id" :value="voice.id">
          {{ voice.label }}{{ voice.language ? ' · ' + voice.language : '' }}
        </option>
      </select>
      <p v-if="!ttsState.voices.length" class="tts-picker__hint">
        {{ $t('ttsEnginePicker.noVoices') }}
      </p>
    </div>

    <tts-download-dialog
      v-model="downloadOpen"
      :provider-id="downloadProviderId"
      :quality="downloadQuality"
      @downloaded="onDownloaded"
      @removed="onRemoved"
    />
  </section>
</template>

<script>
import {
  TTS_PROVIDERS,
  formatBytes,
  ttsProvider,
  ttsQuality
} from 'src/services/tts/registry'
import { getModelManifest } from 'src/services/tts/modelManifests'
import { ttsController, ttsState } from 'src/services/tts/controller'
import { SPEECH_RATE_OPTIONS } from 'src/services/readerPrefs'
import TtsDownloadDialog from 'components/tts/TtsDownloadDialog.vue'

export default {
  name: 'TtsEnginePicker',
  components: { TtsDownloadDialog },
  data () {
    return {
      providers: TTS_PROVIDERS,
      rateOptions: SPEECH_RATE_OPTIONS,
      ttsController,
      ttsState,
      downloadOpen: false,
      downloadProviderId: 'system',
      downloadQuality: 'balanced'
    }
  },
  computed: {
    currentProvider () {
      return ttsProvider(ttsState.providerId)
    },
    currentQuality () {
      return ttsQuality(ttsState.providerId, ttsState.quality)
    },
    qualityRowLabel () {
      return ttsState.providerId === 'pocket-100m'
        ? this.$t('ttsEnginePicker.language')
        : this.$t('ttsEnginePicker.quality')
    },
    qualityGroupLabel () {
      return ttsState.providerId === 'pocket-100m'
        ? this.$t('ttsEnginePicker.speechLanguage')
        : this.$t('ttsEnginePicker.speechQuality')
    }
  },
  watch: {
    'ttsState.downloadPrompt' (prompt) {
      if (!prompt) return
      this.downloadProviderId = prompt.providerId
      this.downloadQuality = prompt.quality
      this.downloadOpen = true
      ttsController.clearDownloadPrompt()
    }
  },
  created () {
    ttsController.syncFromPrefs()
    ttsController.refreshInstalled()
  },
  methods: {
    manifestFor (provider) {
      const qualityId = provider.id === ttsState.providerId ? ttsState.quality : provider.qualities[0].id
      const quality = ttsQuality(provider.id, qualityId)
      return quality.manifestId ? getModelManifest(quality.manifestId) : null
    },
    installedStatus (provider) {
      const manifest = this.manifestFor(provider)
      return manifest ? ttsState.installed[manifest.id] : null
    },
    isInstalled (provider) {
      return Boolean(this.installedStatus(provider)?.installed)
    },
    engineMeta (provider) {
      if (provider.kind === 'system') {
        return this.$t('ttsEnginePicker.systemMeta', {
          language: provider.languageLabel || this.$t('ttsEnginePicker.systemVoices')
        })
      }
      const status = this.installedStatus(provider)
      const qualityId = provider.id === ttsState.providerId ? ttsState.quality : provider.qualities[0].id
      const quality = ttsQuality(provider.id, qualityId)
      const language = provider.languageLabel || (provider.languages || []).join(', ')
      return formatBytes(status?.installed ? status.bytes : quality.downloadBytes) + (language ? ' · ' + language : '')
    },
    engineState (provider) {
      if (provider.kind === 'system') {
        return ttsState.systemVoices.length
          ? this.$t('ttsEnginePicker.installedState')
          : this.$t('ttsEnginePicker.speechUnavailable')
      }
      const status = this.installedStatus(provider)
      if (status?.installed) {
        if (ttsState.providerId === provider.id && ttsState.warming) {
          return this.$t('ttsEnginePicker.readyPreparing')
        }
        return this.$t('ttsEnginePicker.ready')
      }
      if (status?.stale) return this.$t('ttsEnginePicker.update')
      return ''
    },
    async selectProvider (provider) {
      if (provider.id === ttsState.providerId) return
      await ttsController.setProvider(provider.id)
      // Only a single-quality engine can open the confirmation directly.
      // Pocket engines have several presets; the reader should pick one before
      // the download dialog covers the quality controls.
      if (provider.kind === 'local' && !this.isInstalled(provider) && provider.qualities.length === 1) {
        this.openDownload(provider.id)
      }
    },
    async setQuality (quality) {
      await ttsController.setQuality(quality)
    },
    openDownload (providerId) {
      this.downloadProviderId = providerId
      this.downloadQuality = providerId === ttsState.providerId ? ttsState.quality : 'balanced'
      this.downloadOpen = true
    },
    async remove (provider) {
      const quality = provider.id === ttsState.providerId ? ttsState.quality : provider.qualities[0].id
      await ttsController.remove({ providerId: provider.id, quality })
    },
    onDownloaded () {
      ttsController.refreshInstalled()
      ttsController.warm()
    },
    onRemoved () {
      ttsController.refreshInstalled()
    }
  }
}
</script>

<style scoped>
.tts-picker {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.tts-picker__heading {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.tts-picker__engines {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.tts-engine {
  display: flex;
  align-items: stretch;
  gap: 0.25rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.tts-engine.is-active {
  border-color: color-mix(in srgb, var(--c-link) 42%, transparent);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
}

.tts-engine__select {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    "name state"
    "meta state";
  gap: 0 0.4rem;
  flex: 1;
  min-width: 0;
  padding: 0.35rem 0.45rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tts-engine__select:hover,
.tts-engine__select:focus-visible {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.tts-engine__name {
  grid-area: name;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.3;
}

.tts-engine__meta {
  grid-area: meta;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.tts-engine__state {
  grid-area: state;
  align-self: center;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.tts-engine.is-active .tts-engine__state {
  color: var(--c-link-hover);
}

.tts-engine__actions {
  display: flex;
  align-items: center;
  padding-right: 0.2rem;
}

.tts-engine__action {
  padding: 0.2rem 0.35rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-link);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.tts-engine__action:hover,
.tts-engine__action:focus-visible {
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-link-hover);
}

.tts-engine__action--danger {
  color: var(--c-warning);
}

.tts-picker__row {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.tts-picker__row-label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.tts-picker__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.tts-picker__chip {
  padding: 0.18rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.tts-picker__chip:hover,
.tts-picker__chip:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 34%, transparent);
  color: var(--c-link-hover);
}

.tts-picker__chip.is-active {
  border-color: color-mix(in srgb, var(--c-link) 42%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.tts-picker__select {
  width: 100%;
  min-height: 28px;
  padding: 0.15rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2, var(--c-surface-1));
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-2xs);
}

.tts-picker__select:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.tts-picker__hint {
  margin: 0.15rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
