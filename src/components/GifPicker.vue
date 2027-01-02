<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    @show="onShow"
  >
    <q-card class="gif-picker">
      <q-card-section class="gif-picker__head">
        <div>
          <div class="home-eyebrow">GIPHY</div>
          <h2 class="home-panel__title">{{ $t('gifPicker.title') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('gifPicker.closeAria')" :title="$t('common.close')" @click="close" />
      </q-card-section>

      <q-separator />

      <q-card-section class="gif-picker__search">
        <q-input
          v-model="query"
          dense
          outlined
          clearable
          autofocus
          debounce="350"
          :placeholder="$t('gifPicker.placeholder')"
          :aria-label="$t('gifPicker.searchAria')"
          @update:model-value="run(true)"
        >
          <template #prepend>
            <q-icon name="search" />
          </template>
        </q-input>
      </q-card-section>

      <q-card-section class="gif-picker__body">
        <div v-if="loading" class="gif-picker__state" role="status">{{ $t('gifPicker.searching') }}</div>
        <div v-else-if="error" class="gif-picker__state gif-picker__state--error" role="alert">{{ error }}</div>
        <div v-else-if="!gifs.length" class="gif-picker__state">{{ $t('gifPicker.empty') }}</div>
        <div v-else class="gif-picker__grid">
          <button
            v-for="gif in gifs"
            :key="gif.id"
            type="button"
            class="gif-picker__item"
            :title="gif.alt"
            :aria-label="$t('gifPicker.insertAria', { alt: gif.alt })"
            @click="select(gif)"
          >
            <img :src="gif.preview" :alt="gif.alt" loading="lazy" />
          </button>
        </div>

        <div v-if="hasMore && !loading" class="gif-picker__more">
          <q-btn flat no-caps :label="$t('gifPicker.loadMore')" @click="run(false)" />
        </div>
      </q-card-section>

      <q-separator />

      <q-card-actions class="gif-picker__footer">
        <span class="gif-picker__attribution">
          {{ $t('gifPicker.poweredBy') }}
          <a href="https://giphy.com" target="_blank" rel="noopener noreferrer">GIPHY</a>
        </span>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.gif-picker {
  width: 720px;
  max-width: 96vw;
  overflow: hidden;
  background: var(--c-surface-1);
}

.gif-picker__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.8rem 1rem 0.7rem;
}

.gif-picker__search {
  padding: 0.7rem 1rem 0.2rem;
}

.gif-picker__body {
  min-height: 260px;
  max-height: 58vh;
  overflow-y: auto;
  padding: 0.7rem 1rem;
}

.gif-picker__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.gif-picker__item {
  display: block;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  overflow: hidden;
  aspect-ratio: 4 / 3;
  cursor: pointer;
}

.gif-picker__item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gif-picker__item:hover,
.gif-picker__item:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.gif-picker__state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  text-align: center;
}

.gif-picker__state--error {
  color: var(--c-negative);
}

.gif-picker__more {
  display: flex;
  justify-content: center;
  padding-top: 0.55rem;
}

.gif-picker__footer {
  justify-content: flex-end;
  padding: 0.4rem 0.85rem 0.5rem;
}

.gif-picker__attribution {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .gif-picker__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gif-picker__body {
    max-height: 52vh;
  }
}
</style>

<script>
import { t } from 'src/i18n'
import { gifSearchEnabled, searchGifs } from 'src/services/gifSearch'

const ERROR_MESSAGES = {
  'missing-key': 'gifPicker.errorMissingKey',
  'rate-limited': 'gifPicker.errorRateLimited',
  'request-failed': 'gifPicker.errorRequestFailed'
}

export default {
  name: 'GifPicker',
  props: {
    modelValue: { type: Boolean, default: false }
  },
  emits: ['update:modelValue', 'select'],
  data () {
    return {
      query: '',
      gifs: [],
      loading: false,
      error: '',
      hasMore: false,
      offset: 0,
      controller: null,
      enabled: gifSearchEnabled()
    }
  },
  beforeUnmount () {
    this.controller?.abort()
  },
  methods: {
    close () {
      this.$emit('update:modelValue', false)
    },
    onShow () {
      this.run(true)
    },
    async run (reset) {
      if (!this.enabled) {
        this.error = t(ERROR_MESSAGES['missing-key'])
        return
      }

      const offset = reset ? 0 : this.offset
      const controller = new AbortController()
      this.controller?.abort()
      this.controller = controller
      this.loading = true
      this.error = ''

      try {
        const result = await searchGifs({ query: this.query, offset, signal: controller.signal })
        if (this.controller !== controller) return
        this.gifs = reset ? result.gifs : this.gifs.concat(result.gifs)
        this.offset = offset + result.gifs.length
        this.hasMore = result.hasMore
        if (result.error) this.error = t(ERROR_MESSAGES[result.error] || ERROR_MESSAGES['request-failed'])
      } catch (error) {
        if (error?.name !== 'AbortError' && this.controller === controller) {
          this.error = t(ERROR_MESSAGES['request-failed'])
        }
      } finally {
        if (this.controller === controller) this.loading = false
      }
    },
    select (gif) {
      if (!gif?.url) return
      this.$emit('select', gif)
      this.close()
    }
  }
}
</script>
