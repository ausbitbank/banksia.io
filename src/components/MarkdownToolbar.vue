<template>
  <div class="md-toolbar" role="toolbar" :aria-label="$t('markdownToolbar.toolbarAria')">
    <q-btn flat dense round size="sm" icon="format_bold" :aria-label="$t('markdownToolbar.bold')" :title="$t('markdownToolbar.boldTitle')" @click="emitAction('bold')" />
    <q-btn flat dense round size="sm" icon="format_italic" :aria-label="$t('markdownToolbar.italic')" :title="$t('markdownToolbar.italicTitle')" @click="emitAction('italic')" />
    <q-btn flat dense round size="sm" icon="format_underlined" :aria-label="$t('markdownToolbar.underline')" :title="$t('markdownToolbar.underlineTitle')" @click="emitAction('underline')" />
    <q-btn flat dense round size="sm" icon="strikethrough_s" :aria-label="$t('markdownToolbar.strikethrough')" :title="$t('markdownToolbar.strikethroughTitle')" @click="emitAction('strikethrough')" />

    <q-btn-dropdown
      flat
      dense
      round
      size="sm"
      icon="format_size"
      :aria-label="$t('markdownToolbar.heading')"
      :title="$t('markdownToolbar.heading')"
      class="md-toolbar__dropdown"
    >
      <q-list dense role="group" :aria-label="$t('markdownToolbar.headingLevel')">
        <q-item clickable v-close-popup @click="emitAction('heading1')">
          <q-item-section>{{ $t('markdownToolbar.heading1') }}</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="emitAction('heading2')">
          <q-item-section>{{ $t('markdownToolbar.heading2') }}</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="emitAction('heading3')">
          <q-item-section>{{ $t('markdownToolbar.heading3') }}</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <q-btn flat dense round size="sm" icon="format_quote" :aria-label="$t('markdownToolbar.quote')" :title="$t('markdownToolbar.quote')" @click="emitAction('quote')" />
    <q-btn flat dense round size="sm" icon="format_list_bulleted" :aria-label="$t('markdownToolbar.bulletList')" :title="$t('markdownToolbar.bulletList')" @click="emitAction('bulletList')" />
    <q-btn flat dense round size="sm" icon="format_list_numbered" :aria-label="$t('markdownToolbar.numberedList')" :title="$t('markdownToolbar.numberedList')" @click="emitAction('numberList')" />
    <q-btn flat dense round size="sm" icon="checklist" :aria-label="$t('markdownToolbar.taskList')" :title="$t('markdownToolbar.taskList')" @click="emitAction('taskList')" />

    <q-separator vertical class="q-mx-xs" />
    <q-btn flat dense round size="sm" icon="link" :aria-label="$t('markdownToolbar.insertLink')" :title="$t('markdownToolbar.insertLinkTitle')" @click="openLink" />
    <q-btn flat dense round size="sm" icon="add_photo_alternate" :aria-label="$t('markdownToolbar.uploadImage')" :title="$t('markdownToolbar.uploadImage')" @click="$emit('upload')" />
    <q-btn flat dense round size="sm" icon="image" :aria-label="$t('markdownToolbar.insertImageUrl')" :title="$t('markdownToolbar.insertImageUrl')" @click="openImage" />
    <q-btn
      v-if="gifEnabled"
      flat
      dense
      round
      size="sm"
      icon="gif_box"
      :aria-label="$t('markdownToolbar.insertGif')"
      :title="$t('markdownToolbar.insertGif')"
      @click="gifOpen = true"
    />
    <q-btn flat dense round size="sm" icon="format_align_center" :aria-label="$t('markdownToolbar.center')" :title="$t('markdownToolbar.center')" @click="emitAction('center')" />
    <q-btn flat dense round size="sm" icon="video_library" :aria-label="$t('markdownToolbar.mediaEmbed')" :title="$t('markdownToolbar.mediaEmbedTitle')" @click="openMedia" />
    <q-btn flat dense round size="sm" icon="grid_view" :aria-label="$t('markdownToolbar.gallery')" :title="$t('markdownToolbar.galleryTitle')" @click="openGallery" />
    <q-btn flat dense round size="sm" icon="table_chart" :aria-label="$t('markdownToolbar.insertTable')" :title="$t('markdownToolbar.insertTable')" @click="openTable" />
    <q-btn flat dense round size="sm" icon="code" :aria-label="$t('markdownToolbar.inlineCode')" :title="$t('markdownToolbar.inlineCode')" @click="emitAction('inlineCode')" />
    <q-btn flat dense round size="sm" icon="data_object" :aria-label="$t('markdownToolbar.codeBlock')" :title="$t('markdownToolbar.codeBlock')" @click="emitAction('codeBlock')" />
    <q-btn flat dense round size="sm" icon="horizontal_rule" :aria-label="$t('markdownToolbar.divider')" :title="$t('markdownToolbar.divider')" @click="emitAction('divider')" />
    <q-space />
    <slot name="end" />
  </div>

  <q-dialog v-model="linkOpen">
    <q-card class="md-toolbar__dialog">
      <q-card-section class="md-toolbar__dialog-head">
        <div>
          <div class="home-eyebrow">Markdown</div>
          <h2 class="home-panel__title">{{ $t('markdownToolbar.insertLink') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('markdownToolbar.closeLinkDialog')" :title="$t('common.close')" @click="linkOpen = false" />
      </q-card-section>
      <q-separator />
      <q-card-section class="md-toolbar__fields">
        <q-input v-model.trim="linkLabel" :label="$t('markdownToolbar.linkText')" dense outlined autofocus :aria-label="$t('markdownToolbar.linkText')" />
        <q-input v-model.trim="linkUrl" :label="$t('markdownToolbar.url')" dense outlined :aria-label="$t('markdownToolbar.linkUrlAria')" hint="https://…" @keyup.enter="insertLink" />
        <div v-if="linkError" class="md-toolbar__error" role="alert">{{ linkError }}</div>
      </q-card-section>
      <q-card-actions align="right" class="md-toolbar__actions">
        <q-btn flat no-caps :label="$t('common.cancel')" @click="linkOpen = false" />
        <q-btn unelevated no-caps color="primary" icon="add_link" :label="$t('markdownToolbar.insertLink')" @click="insertLink" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <q-dialog v-model="imageOpen">
    <q-card class="md-toolbar__dialog">
      <q-card-section class="md-toolbar__dialog-head">
        <div>
          <div class="home-eyebrow">Markdown</div>
          <h2 class="home-panel__title">{{ $t('markdownToolbar.insertImage') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('markdownToolbar.closeImageDialog')" :title="$t('common.close')" @click="imageOpen = false" />
      </q-card-section>
      <q-separator />
      <q-card-section class="md-toolbar__fields">
        <q-input v-model.trim="imageAlt" :label="$t('markdownToolbar.altText')" dense outlined autofocus :aria-label="$t('markdownToolbar.altTextAria')" :hint="$t('markdownToolbar.altTextHint')" />
        <q-input v-model.trim="imageUrl" :label="$t('markdownToolbar.imageUrl')" dense outlined :aria-label="$t('markdownToolbar.imageUrl')" hint="https://…" @keyup.enter="insertImage" />
        <div v-if="imageError" class="md-toolbar__error" role="alert">{{ imageError }}</div>
      </q-card-section>
      <q-card-actions align="right" class="md-toolbar__actions">
        <q-btn flat no-caps :label="$t('common.cancel')" @click="imageOpen = false" />
        <q-btn unelevated no-caps color="primary" icon="add_photo_alternate" :label="$t('markdownToolbar.insertImage')" @click="insertImage" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <q-dialog v-model="tableOpen">
    <q-card class="md-toolbar__dialog">
      <q-card-section class="md-toolbar__dialog-head">
        <div>
          <div class="home-eyebrow">Markdown</div>
          <h2 class="home-panel__title">{{ $t('markdownToolbar.insertTable') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('markdownToolbar.closeTableDialog')" :title="$t('common.close')" @click="tableOpen = false" />
      </q-card-section>
      <q-separator />
      <q-card-section class="md-toolbar__fields">
        <div class="md-toolbar__row">
          <q-input v-model.number="tableColumns" type="number" min="1" max="8" :label="$t('markdownToolbar.columns')" dense outlined :aria-label="$t('markdownToolbar.columnsAria')" />
          <q-input v-model.number="tableRows" type="number" min="2" max="20" :label="$t('markdownToolbar.rows')" dense outlined :aria-label="$t('markdownToolbar.rowsAria')" />
        </div>
        <p class="md-toolbar__hint">{{ $t('markdownToolbar.tableHint') }}</p>
      </q-card-section>
      <q-card-actions align="right" class="md-toolbar__actions">
        <q-btn flat no-caps :label="$t('common.cancel')" @click="tableOpen = false" />
        <q-btn unelevated no-caps color="primary" icon="table_chart" :label="$t('markdownToolbar.insertTable')" @click="insertTable" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <q-dialog v-model="mediaOpen">
    <q-card class="md-toolbar__dialog">
      <q-card-section class="md-toolbar__dialog-head">
        <div>
          <div class="home-eyebrow">Markdown</div>
          <h2 class="home-panel__title">{{ $t('markdownToolbar.insertMedia') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('markdownToolbar.closeMediaDialog')" :title="$t('common.close')" @click="mediaOpen = false" />
      </q-card-section>
      <q-separator />
      <q-card-section class="md-toolbar__fields">
        <q-input
          v-model.trim="mediaUrl"
          :label="$t('markdownToolbar.mediaUrl')"
          dense
          outlined
          autofocus
          :aria-label="$t('markdownToolbar.mediaUrl')"
          :hint="$t('markdownToolbar.mediaHint')"
          @update:model-value="detectMedia"
          @keyup.enter="insertMedia"
        />
        <div v-if="mediaDetected" class="md-toolbar__media">
          <img v-if="mediaDetected.thumbnail" :src="mediaDetected.thumbnail" :alt="$t('markdownToolbar.providerThumbnail', { provider: mediaDetected.provider })" />
          <div>
            <div class="md-toolbar__media-provider">{{ mediaDetected.provider }}</div>
            <div class="md-toolbar__media-kind">{{ mediaDetected.kind }} · {{ $t('markdownToolbar.insertsA') }} {{ $t(mediaDetected.kind === 'audio' || mediaDetected.kind === 'live' ? 'markdownToolbar.player' : 'markdownToolbar.link') }}</div>
          </div>
        </div>
        <div v-if="mediaError" class="md-toolbar__error" role="alert">{{ mediaError }}</div>
      </q-card-section>
      <q-card-actions align="right" class="md-toolbar__actions">
        <q-btn flat no-caps :label="$t('common.cancel')" @click="mediaOpen = false" />
        <q-btn unelevated no-caps color="primary" icon="video_library" :label="$t('markdownToolbar.insertMedia')" @click="insertMedia" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <gallery-dialog
    v-if="galleryOpen"
    v-model="galleryOpen"
    :images="galleryImages"
    @insert="insertGallery"
  />

  <gif-picker v-if="gifEnabled" v-model="gifOpen" @select="insertGif" />
</template>

<style scoped>
.md-toolbar {
  display: flex;
  align-items: center;
  gap: 0.05rem;
  overflow-x: auto;
  padding: 0.25rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-bottom: 0;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.md-toolbar .q-btn,
.md-toolbar__dropdown {
  flex: none;
}

.md-toolbar__dropdown :deep(.q-btn__content) {
  gap: 0;
}

.md-toolbar__dialog {
  width: 480px;
  max-width: 94vw;
  overflow: hidden;
  background: var(--c-surface-1);
}


.md-toolbar__dialog-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.8rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.md-toolbar__fields {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.85rem 1rem;
}

.md-toolbar__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.55rem;
}

.md-toolbar__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.md-toolbar__error {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-negative);
  font-size: var(--fs-2xs);
}

.md-toolbar__media {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.md-toolbar__media img {
  width: 104px;
  height: 58px;
  object-fit: cover;
  border-radius: 3px;
}

.md-toolbar__media-provider {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.md-toolbar__media-kind {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.md-toolbar__actions {
  padding: 0.55rem 0.85rem 0.7rem;
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

@media (max-width: 599px) {
  .md-toolbar {
    flex-wrap: wrap;
    overflow-x: visible;
  }

  .md-toolbar :deep(.q-space) {
    display: none;
  }
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
import { gifSearchEnabled } from 'src/services/gifSearch'
import { safeExternalUrl } from 'src/utils/safeUrl'
import { hiveRelativePath } from 'src/utils/hiveLinks'
import { detectEmbed } from 'src/services/embeds'
import { t } from 'src/i18n'

const GalleryDialog = defineAsyncComponent(() => import('components/GalleryDialog.vue'))
const GifPicker = defineAsyncComponent(() => import('components/GifPicker.vue'))

export default {
  name: 'MarkdownToolbar',
  components: { GalleryDialog, GifPicker },
  props: {
    galleryImages: { type: Array, default: () => [] },
    convertHiveLinks: { type: Boolean, default: true }
  },
  emits: ['action', 'upload'],
  data () {
    return {
      linkOpen: false,
      linkLabel: '',
      linkUrl: '',
      linkError: '',
      imageOpen: false,
      imageAlt: '',
      imageUrl: '',
      imageError: '',
      tableOpen: false,
      tableRows: 3,
      tableColumns: 3,
      galleryOpen: false,
      gifOpen: false,
      gifEnabled: gifSearchEnabled(),
      mediaOpen: false,
      mediaUrl: '',
      mediaError: '',
      mediaDetected: null
    }
  },
  methods: {
    emitAction (type) {
      this.$emit('action', { type })
    },
    openLink () {
      this.linkLabel = ''
      this.linkUrl = ''
      this.linkError = ''
      this.linkOpen = true
    },
    insertLink () {
      const raw = String(this.linkUrl || '').trim()
      const relative = this.convertHiveLinks ? hiveRelativePath(raw) : ''
      const url = relative || safeExternalUrl(raw, { allowMailto: true })
      if (!url) {
        this.linkError = t('markdownToolbar.invalidLink')
        return
      }
      this.linkError = ''
      const label = this.linkLabel || (relative === '/' ? raw : url)
      this.$emit('action', { type: 'link', label, url })
      this.linkOpen = false
    },
    openImage () {
      this.imageAlt = ''
      this.imageUrl = ''
      this.imageError = ''
      this.imageOpen = true
    },
    insertImage () {
      const url = safeExternalUrl(this.imageUrl)
      if (!url) {
        this.imageError = t('markdownToolbar.invalidImageUrl')
        return
      }
      this.imageError = ''
      this.$emit('action', { type: 'image', alt: this.imageAlt || t('markdownToolbar.defaultImageAlt'), url })
      this.imageOpen = false
    },
    openTable () {
      this.tableRows = 3
      this.tableColumns = 3
      this.tableOpen = true
    },
    insertTable () {
      this.$emit('action', {
        type: 'table',
        rows: Math.min(20, Math.max(2, Number(this.tableRows) || 3)),
        columns: Math.min(8, Math.max(1, Number(this.tableColumns) || 3))
      })
      this.tableOpen = false
    },
    openGallery () {
      this.galleryOpen = true
    },
    insertGallery (images) {
      if (!Array.isArray(images) || images.length < 2) return
      this.$emit('action', { type: 'gallery', images })
      this.galleryOpen = false
    },
    insertGif (gif) {
      if (!gif?.url) return
      this.$emit('action', { type: 'image', alt: gif.alt || 'GIF', url: gif.url })
      this.gifOpen = false
    },
    openMedia () {
      this.mediaUrl = ''
      this.mediaError = ''
      this.mediaDetected = null
      this.mediaOpen = true
    },
    detectMedia () {
      this.mediaDetected = detectEmbed(this.mediaUrl)
      this.mediaError = ''
    },
    insertMedia () {
      const detected = detectEmbed(this.mediaUrl)
      if (!detected) {
        this.mediaError = t('markdownToolbar.invalidMediaUrl')
        return
      }
      this.$emit('action', { type: 'embed', markdown: detected.markdown })
      this.mediaOpen = false
    }
  }
}
</script>
