<template>
  <q-dialog :model-value="modelValue" @update:model-value="value => $emit('update:modelValue', value)">
    <q-card class="gallery-dialog">
      <q-card-section class="gallery-dialog__head">
        <div>
          <div class="home-eyebrow">Markdown</div>
          <h2 class="home-panel__title">{{ $t('galleryDialog.insert') }}</h2>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('galleryDialog.closeAria')" :title="$t('common.close')" @click="$emit('update:modelValue', false)" />
      </q-card-section>
      <q-separator />
      <q-card-section class="gallery-dialog__body">
        <p v-if="!images.length" class="gallery-dialog__hint">
          {{ $t('galleryDialog.emptyHint') }}
        </p>
        <div v-else class="gallery-dialog__grid">
          <button
            v-for="image in images"
            :key="image.url"
            type="button"
            class="gallery-dialog__tile"
            :class="{ 'is-selected': order.includes(image.url) }"
            :aria-pressed="order.includes(image.url)"
            :aria-label="$t('galleryDialog.toggleAria', { image: image.alt || $t('galleryDialog.image') })"
            @click="toggle(image)"
          >
            <img :src="image.url" :alt="image.alt || $t('galleryDialog.galleryImageAlt')" loading="lazy" />
            <span class="gallery-dialog__label">{{ image.alt || $t('galleryDialog.imageLabel') }}</span>
            <span v-if="order.includes(image.url)" class="gallery-dialog__order" aria-hidden="true">
              {{ order.indexOf(image.url) + 1 }}
            </span>
          </button>
        </div>
        <p v-if="images.length" class="gallery-dialog__hint">
          {{ $t('galleryDialog.orderHint') }}
        </p>
      </q-card-section>
      <q-card-actions align="right" class="gallery-dialog__actions">
        <q-btn flat no-caps :label="$t('common.cancel')" @click="$emit('update:modelValue', false)" />
        <q-btn
          unelevated
          no-caps
          color="primary"
          icon="grid_view"
          :label="$t('galleryDialog.insert')"
          :disable="order.length < 2"
          @click="insert"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
export default {
  name: 'GalleryDialog',
  props: {
    modelValue: { type: Boolean, default: false },
    images: { type: Array, default: () => [] }
  },
  emits: ['update:modelValue', 'insert'],
  data () {
    return { order: [] }
  },
  methods: {
    toggle (image) {
      if (!image || !image.url) return
      const index = this.order.indexOf(image.url)
      if (index === -1) this.order.push(image.url)
      else this.order.splice(index, 1)
    },
    insert () {
      const images = this.order
        .map(url => this.images.find(image => image.url === url))
        .filter(Boolean)
      if (images.length < 2) return
      this.$emit('insert', images)
      this.$emit('update:modelValue', false)
    }
  }
}
</script>

<style scoped>
.gallery-dialog {
  width: 640px;
  max-width: 94vw;
  overflow: hidden;
  background: var(--c-surface-1);
}

.gallery-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.8rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.gallery-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.85rem 1rem;
}

.gallery-dialog__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 0.5rem;
  max-height: 52vh;
  overflow: auto;
}

.gallery-dialog__tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.gallery-dialog__tile:hover,
.gallery-dialog__tile:focus-visible {
  border-color: var(--c-link);
  outline: none;
}

.gallery-dialog__tile.is-selected {
  border-color: var(--c-link);
  box-shadow: inset 0 0 0 1px var(--c-link);
}

.gallery-dialog__tile img {
  width: 100%;
  height: 82px;
  object-fit: cover;
  border-radius: 3px;
}

.gallery-dialog__label {
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gallery-dialog__order {
  position: absolute;
  top: 0.4rem;
  right: 0.4rem;
  min-width: 1.35rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background: var(--c-link);
  color: var(--c-bg-deep);
  font-size: var(--fs-2xs);
  font-weight: 700;
  line-height: 1.35rem;
  text-align: center;
}

.gallery-dialog__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.gallery-dialog__actions {
  padding: 0.55rem 0.85rem 0.7rem;
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}
</style>
