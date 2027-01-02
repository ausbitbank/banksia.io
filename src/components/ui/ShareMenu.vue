<template>
  <q-btn
    flat
    dense
    round
    icon="share"
    :aria-label="$t('shareMenu.share', { title: title || $t('shareMenu.thisPage') })"
    :title="$t('shareMenu.share', { title: title || $t('shareMenu.thisPage') })"
  >
    <q-menu auto-close>
      <q-list dense class="share-menu" role="menu" :aria-label="$t('shareMenu.actionsAria')">
        <q-item clickable role="menuitem" @click="copyLink">
          <q-item-section avatar><q-icon name="link" size="18px" /></q-item-section>
          <q-item-section>{{ $t('userLogin.copyLink') }}</q-item-section>
        </q-item>
        <q-item clickable role="menuitem" @click="copyMarkdown">
          <q-item-section avatar><q-icon name="code" size="18px" /></q-item-section>
          <q-item-section>{{ $t('shareMenu.copyMarkdown') }}</q-item-section>
        </q-item>
        <q-item v-if="canNativeShare" clickable role="menuitem" @click="nativeShare">
          <q-item-section avatar><q-icon name="ios_share" size="18px" /></q-item-section>
          <q-item-section>{{ $t('shareMenu.shareEllipsis') }}</q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'

export default {
  name: 'ShareMenu',
  props: {
    title: { type: String, default: '' },
    text: { type: String, default: '' },
    path: { type: String, default: '' }
  },
  computed: {
    shareUrl () {
      if (this.path) {
        try {
          return new URL(this.path, window.location.origin).href
        } catch {
          return window.location.href
        }
      }
      return window.location.href
    },
    canNativeShare () {
      return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    }
  },
  methods: {
    async copyLink () {
      try {
        await copyToClipboard(this.shareUrl)
        this.$q.notify({ message: t('shareMenu.linkCopied'), color: 'green', icon: 'link', timeout: 1800 })
      } catch {
        this.$q.notify({ message: t('shareMenu.copyLinkFailed'), color: 'negative', icon: 'warning' })
      }
    },
    async copyMarkdown () {
      const label = this.title || this.shareUrl
      try {
        await copyToClipboard('[' + label + '](' + this.shareUrl + ')')
        this.$q.notify({ message: t('shareMenu.markdownCopied'), color: 'green', icon: 'code', timeout: 1800 })
      } catch {
        this.$q.notify({ message: t('shareMenu.copyMarkdownFailed'), color: 'negative', icon: 'warning' })
      }
    },
    async nativeShare () {
      try {
        await navigator.share({
          title: this.title || document.title,
          text: this.text || this.title || '',
          url: this.shareUrl
        })
      } catch {
        // User cancelled or the browser rejected the share sheet.
      }
    }
  }
}
</script>

<style scoped>
.share-menu {
  min-width: 190px;
}
</style>
