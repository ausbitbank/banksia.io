<template>
  <img
    v-if="resolvedSrc"
    v-bind="$attrs"
    :src="failed ? src : resolvedSrc"
    :srcset="failed ? null : resolvedSrcset"
    :sizes="failed ? null : sizes"
    :loading="priority ? 'eager' : loading"
    :fetchpriority="priority ? 'high' : undefined"
    decoding="async"
    @error="failed = true"
  />
</template>

<script>
import { blogImageSrcset, blogImageUrl } from 'src/services/blog/blogImages'

/**
 * A blog <img> that asks the selected image proxy for a display-sized copy and
 * still shows the original if the proxy cannot fetch the source. Extra
 * attributes (class, alt, width, height, aria-*) fall through to the image.
 */
export default {
  name: 'BlogImage',
  inheritAttrs: false,
  props: {
    src: { type: String, default: '' },
    // Width requested from the proxy, not an image element attribute.
    resizeWidth: { type: Number, default: 640 },
    resizeWidths: { type: Array, default: () => [] },
    sizes: { type: String, default: '' },
    priority: { type: Boolean, default: false },
    loading: { type: String, default: 'lazy' }
  },
  data () {
    return { failed: false }
  },
  computed: {
    resolvedSrc () {
      return blogImageUrl(this.src, this.resizeWidth)
    },
    resolvedSrcset () {
      if (!this.resizeWidths.length) return ''
      return blogImageSrcset(this.src, this.resizeWidths)
    }
  },
  watch: {
    src () {
      this.failed = false
    }
  }
}
</script>
