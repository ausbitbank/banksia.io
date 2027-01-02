<template>
  <div class="share-buttons">
    <q-btn
      v-if="nativeSupported"
      unelevated
      no-caps
      color="primary"
      icon="ios_share"
      :label="$t('shareButtons.share')"
      class="share-buttons__native"
      @click="nativeShare"
    />
    <q-btn
      v-for="service in services"
      :key="service.id"
      dense
      push
      no-caps
      class="hvr share-buttons__service"
      :icon="service.icon"
      :label="service.label"
      @click="share(service.id)"
    />
    <q-btn-dropdown
      dense
      push
      no-caps
      icon="format_quote"
      :label="$t('shareButtons.quote')"
      class="share-buttons__quote"
    >
      <q-list dense class="share-buttons__quote-menu" role="menu" :aria-label="$t('shareButtons.quoteAria')">
        <q-item
          v-for="service in quoteServices"
          :key="'quote-' + service.id"
          clickable
          role="menuitem"
          @click="quote(service.id)"
        >
          <q-item-section avatar>
            <q-icon :name="service.icon" size="18px" aria-hidden="true" />
          </q-item-section>
          <q-item-section>{{ $t('shareButtons.quoteOn', { service: service.label }) }}</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>
    <q-btn
      dense
      push
      no-caps
      icon="content_copy"
      :label="$t('shareButtons.copyUrl')"
      class="share-buttons__copy"
      @click="copy"
    />
  </div>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'
import {
  QUOTE_SERVICES,
  SHARE_SERVICES,
  buildQuoteUrl,
  buildShareUrl,
  normalizeShareUrl,
  shareText
} from 'src/utils/shareLinks'

export default {
  name: 'shareButtons',
  props: {
    title: { type: String, default: '' },
    url: { type: String, default: '' }
  },
  data () {
    return {
      services: SHARE_SERVICES
    }
  },
  computed: {
    nativeSupported () {
      return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    },
    shareUrl () {
      return normalizeShareUrl(this.url || (typeof window !== 'undefined' ? window.location.href : ''))
    },
    shareTitle () {
      return shareText(this.title) || (typeof document !== 'undefined' ? shareText(document.title) : '')
    },
    quoteServices () {
      return this.services.filter(service => QUOTE_SERVICES.includes(service.id))
    }
  },
  methods: {
    share (service) {
      const href = buildShareUrl(service, { title: this.shareTitle, url: this.shareUrl })
      if (!href) return
      window.open(href, '_blank', 'noopener,noreferrer')
    },
    quote (service) {
      const href = buildQuoteUrl(service, { title: this.shareTitle, url: this.shareUrl })
      if (!href) return
      window.open(href, '_blank', 'noopener,noreferrer')
    },
    async copy () {
      const url = this.shareUrl
      try {
        const copied = await copyToClipboard(url)
        if (copied === false) throw new Error('Clipboard unavailable')
        this.$q.notify({ type: 'positive', message: t('shareButtons.copied'), caption: url, timeout: 2600 })
      } catch {
        this.$q.notify({ type: 'negative', message: t('shareButtons.copyFailed'), caption: url, timeout: 5000 })
      }
    },
    async nativeShare () {
      if (!this.nativeSupported) return
      try {
        await navigator.share({
          title: this.shareTitle || undefined,
          text: this.shareTitle || undefined,
          url: this.shareUrl
        })
      } catch (error) {
        // A cancelled share sheet is not an error worth interrupting the reader.
        if (error && error.name === 'AbortError') return
        this.copy()
      }
    }
  }
}
</script>

<style scoped>
.share-buttons {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.share-buttons__native {
  margin-right: 0.25rem;
}

.share-buttons__service.q-btn,
.share-buttons__copy.q-btn,
.share-buttons__quote.q-btn {
  min-height: 34px;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.share-buttons__quote-menu {
  min-width: 190px;
}
</style>
