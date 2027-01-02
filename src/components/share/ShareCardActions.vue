<template>
  <div class="share-card-actions">
    <q-btn
      unelevated
      no-caps
      color="primary"
      icon="download"
      :label="$t('shareCardActions.downloadPng')"
      :loading="busy"
      @click="download"
    />
    <q-btn
      v-if="getStoryBlob"
      outline
      no-caps
      icon="smartphone"
      :label="$t('shareCardActions.storyPng')"
      :loading="storyBusy"
      @click="downloadStory"
    />
    <q-btn outline no-caps icon="share" :label="$t('shareCardActions.share')" :loading="busy">
      <q-menu auto-close>
        <q-list dense class="share-card-actions__menu" role="menu" :aria-label="$t('shareCardActions.menuAria')">
          <q-item
            v-for="network in networks"
            :key="network.id"
            clickable
            role="menuitem"
            @click="share(network)"
          >
            <q-item-section avatar>
              <q-icon :name="network.icon" size="18px" aria-hidden="true" />
            </q-item-section>
            <q-item-section>
              {{ network.id === 'discord' ? $t('shareCardActions.copyForDiscord') : $t('shareCardActions.shareTo', { network: network.label }) }}
            </q-item-section>
          </q-item>
          <q-separator />
          <q-item clickable role="menuitem" @click="copyImage">
            <q-item-section avatar><q-icon name="content_copy" size="18px" aria-hidden="true" /></q-item-section>
            <q-item-section>{{ $t('shareCardActions.copyImage') }}</q-item-section>
          </q-item>
          <q-item clickable role="menuitem" @click="copyLink">
            <q-item-section avatar><q-icon name="link" size="18px" aria-hidden="true" /></q-item-section>
            <q-item-section>{{ $t('shareCardActions.copyLink') }}</q-item-section>
          </q-item>
          <q-item v-if="nativeSupported" clickable role="menuitem" @click="nativeShare">
            <q-item-section avatar><q-icon name="ios_share" size="18px" aria-hidden="true" /></q-item-section>
            <q-item-section>{{ $t('shareCardActions.shareNative') }}</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
  </div>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'
import {
  SHARE_NETWORKS,
  canNativeShareFile,
  copyImageBlob,
  downloadBlob,
  shareIntentUrl
} from 'src/services/shareCard'

export default {
  name: 'ShareCardActions',
  props: {
    filename: { type: String, default: 'banksia-card.png' },
    title: { type: String, default: '' },
    text: { type: String, default: '' },
    url: { type: String, default: '' },
    getBlob: { type: Function, required: true },
    getStoryBlob: { type: Function, default: null },
    storyFilename: { type: String, default: 'banksia-story.png' }
  },
  data () {
    return {
      busy: false,
      storyBusy: false,
      cachedBlob: null,
      cachedStoryBlob: null
    }
  },
  computed: {
    networks () {
      return SHARE_NETWORKS
    },
    nativeSupported () {
      return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    },
    shareUrl () {
      if (this.url) return this.url
      if (typeof window !== 'undefined') return window.location.href
      return ''
    }
  },
  methods: {
    async resolveBlob () {
      if (this.cachedBlob) return this.cachedBlob
      const blob = await this.getBlob()
      if (!(blob instanceof Blob)) throw new Error(t('shareCardActions.errorRendererPng'))
      this.cachedBlob = blob
      return blob
    },
    notify (message, color = 'green', icon = 'check') {
      this.$q.notify({ message, color, icon, timeout: 3200 })
    },
    async download () {
      this.busy = true
      try {
        const blob = await this.resolveBlob()
        if (!downloadBlob(blob, this.filename)) throw new Error(t('shareCardActions.errorDownloadFailed'))
        this.notify(t('shareCardActions.pngDownloaded'), 'green', 'download')
      } catch (error) {
        this.notify(error?.message || t('shareCardActions.errorGeneratePng'), 'negative', 'warning')
      } finally {
        this.busy = false
      }
    },
    async resolveStoryBlob () {
      if (this.cachedStoryBlob) return this.cachedStoryBlob
      const blob = await this.getStoryBlob()
      if (!(blob instanceof Blob)) throw new Error(t('shareCardActions.errorStoryRendererPng'))
      this.cachedStoryBlob = blob
      return blob
    },
    async downloadStory () {
      this.storyBusy = true
      try {
        const blob = await this.resolveStoryBlob()
        if (!downloadBlob(blob, this.storyFilename)) throw new Error(t('shareCardActions.errorDownloadFailed'))
        this.notify(t('shareCardActions.storyDownloaded'), 'green', 'download')
      } catch (error) {
        this.notify(error?.message || t('shareCardActions.errorGenerateStory'), 'negative', 'warning')
      } finally {
        this.storyBusy = false
      }
    },
    async copyImage () {
      this.busy = true
      try {
        const blob = await this.resolveBlob()
        const copied = await copyImageBlob(blob)
        if (!copied) throw new Error(t('shareCardActions.errorCannotCopyImages'))
        this.notify(t('shareCardActions.imageCopied'), 'green', 'content_copy')
      } catch (error) {
        this.notify(error?.message || t('shareCardActions.errorCopyImage'), 'negative', 'warning')
      } finally {
        this.busy = false
      }
    },
    async copyLink () {
      try {
        await copyToClipboard(this.shareUrl)
        this.notify(t('shareCardActions.linkCopied'), 'green', 'link')
      } catch {
        this.notify(t('shareCardActions.errorCopyLink'), 'negative', 'warning')
      }
    },
    async share (network) {
      if (!network?.id) return
      // Open the composer before the async render so browsers treat it as part
      // of the click, not a blocked popup.
      const win = network.id === 'discord' || typeof window === 'undefined'
        ? null
        : window.open('about:blank', '_blank')
      this.busy = true
      try {
        const blob = await this.resolveBlob()
        const downloaded = downloadBlob(blob, this.filename)
        if (network.id === 'discord') {
          const copied = await copyImageBlob(blob)
          await copyToClipboard([this.text, this.shareUrl].filter(Boolean).join('\n\n'))
          this.notify(
            copied
              ? t('shareCardActions.discordImageCaption')
              : downloaded
                ? t('shareCardActions.discordPngCaption')
                : t('shareCardActions.discordCaption'),
            'green',
            'content_copy'
          )
          return
        }
        const href = shareIntentUrl(network.id, { text: this.text, url: this.shareUrl })
        if (!href) throw new Error(t('shareCardActions.errorNoShareLink'))
        if (win && !win.closed) {
          win.opener = null
          win.location.replace(href)
        } else if (typeof window !== 'undefined') {
          window.open(href, '_blank', 'noopener,noreferrer')
        }
        this.notify(
          downloaded ? t('shareCardActions.pngDownloadedAttach') : t('shareCardActions.openingComposer'),
          'green',
          'download'
        )
      } catch (error) {
        if (win && !win.closed) win.close()
        this.notify(error?.message || t('shareCardActions.errorShareComposer'), 'negative', 'warning')
      } finally {
        this.busy = false
      }
    },
    async nativeShare () {
      this.busy = true
      try {
        const blob = await this.resolveBlob()
        const file = new File([blob], this.filename, { type: 'image/png' })
        if (!canNativeShareFile(file)) {
          downloadBlob(blob, this.filename)
          this.notify(t('shareCardActions.errorCannotAttach'), 'green', 'download')
          return
        }
        await navigator.share({
          title: this.title || document.title,
          text: this.text || '',
          url: this.shareUrl,
          files: [file]
        })
      } catch {
        // The user cancelled the native share sheet.
      } finally {
        this.busy = false
      }
    }
  }
}
</script>

<style scoped>
.share-card-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.share-card-actions__menu {
  min-width: 230px;
}
</style>
