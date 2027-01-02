<template>
  <span
    class="nft-glyph"
    :class="['nft-glyph--' + size, 'nft-glyph--tone-' + tone]"
    role="img"
    :aria-label="accessibleLabel"
  >
    <img
      v-if="showImage"
      :src="media.url"
      alt=""
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="onImageError"
    >
    <span v-else class="nft-glyph__monogram" aria-hidden="true">{{ monogram }}</span>
  </span>
</template>

<script>
import {
  nftCollectionMonogram,
  nftCollectionTone,
  resolveNftCollectionMedia
} from 'src/services/hive/nftMedia'
import { t } from 'src/i18n'

export default {
  name: 'NftCollectionGlyph',
  props: {
    type: { type: Object, default: null },
    size: {
      type: String,
      default: 'md',
      validator: value => ['sm', 'md', 'banner'].includes(value)
    }
  },
  data () {
    return {
      failedUrl: ''
    }
  },
  computed: {
    media () {
      return resolveNftCollectionMedia(this.type)
    },
    showImage () {
      return Boolean(this.media.url) && this.media.url !== this.failedUrl
    },
    monogram () {
      return nftCollectionMonogram(this.type)
    },
    tone () {
      return nftCollectionTone(this.type)
    },
    accessibleLabel () {
      const name = this.type && typeof this.type.name === 'string' ? this.type.name.trim() : ''
      if (name) return this.showImage ? t('nftCollectionGlyph.artworkLabel', { name }) : name
      return this.media.alt || t('nftCollectionGlyph.fallbackLabel')
    }
  },
  watch: {
    'media.url' () {
      this.failedUrl = ''
    }
  },
  methods: {
    onImageError () {
      this.failedUrl = this.media.url
    }
  }
}
</script>

<style scoped>
.nft-glyph {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  color: var(--c-text);
  line-height: 1;
}

.nft-glyph--sm {
  width: 44px;
  height: 44px;
  padding: 4px;
  border-radius: var(--radius-sm);
}

.nft-glyph--md {
  width: 88px;
  height: 88px;
  padding: 8px;
}

.nft-glyph--banner {
  width: 100%;
  height: 104px;
  padding: var(--space-3);
}

.nft-glyph__monogram {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.nft-glyph--md .nft-glyph__monogram {
  font-size: var(--fs-lg);
}

.nft-glyph--banner .nft-glyph__monogram {
  font-size: clamp(1.4rem, 4vw, 2rem);
}

.nft-glyph img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.nft-glyph--tone-0 {
  background: color-mix(in srgb, var(--c-link) 16%, var(--c-surface-2));
}

.nft-glyph--tone-1 {
  background: color-mix(in srgb, var(--c-primary) 18%, var(--c-surface-2));
}

.nft-glyph--tone-2 {
  background: color-mix(in srgb, var(--c-accent) 16%, var(--c-surface-2));
}

.nft-glyph--tone-3 {
  background: color-mix(in srgb, var(--c-positive) 14%, var(--c-surface-2));
}

.nft-glyph--tone-4 {
  background: color-mix(in srgb, var(--c-warning) 14%, var(--c-surface-2));
}

.nft-glyph--tone-5 {
  background: color-mix(in srgb, var(--c-info) 14%, var(--c-surface-2));
}
</style>
