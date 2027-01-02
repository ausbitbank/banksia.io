<template>
  <div class="device-pairing-qr" :style="{ width: sizePx, height: sizePx }">
    <img
      v-if="dataUrl"
      :src="dataUrl"
      :alt="label || t('devicePairingQr.alt')"
      draggable="false"
    >
    <span v-else class="device-pairing-qr__placeholder" aria-hidden="true" />
  </div>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'DevicePairingQr',
  props: {
    text: { type: String, default: '' },
    label: { type: String, default: '' },
    size: { type: Number, default: 240 }
  },
  data () {
    return {
      dataUrl: '',
      renderToken: 0
    }
  },
  computed: {
    sizePx () {
      return String(Math.max(120, Number(this.size) || 240)) + 'px'
    }
  },
  watch: {
    text: {
      immediate: true,
      handler (value) {
        this.render(value)
      }
    }
  },
  beforeUnmount () {
    this.renderToken += 1
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    async render (value) {
      const token = ++this.renderToken
      const text = String(value || '')
      if (!text) {
        this.dataUrl = ''
        return
      }
      try {
        const { renderSVG } = await import('uqr')
        if (token !== this.renderToken) return
        const svg = renderSVG(text, {
          ecc: 'L',
          border: 2,
          pixelSize: 5,
          blackColor: '#000000',
          whiteColor: '#ffffff'
        })
        this.dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      } catch {
        if (token === this.renderToken) this.dataUrl = ''
      }
    }
  }
}
</script>

<style scoped>
.device-pairing-qr {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 0.45rem;
  border-radius: var(--radius-md);
  background: #fff;
  box-sizing: border-box;
}

.device-pairing-qr img {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}

.device-pairing-qr__placeholder {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}
</style>
