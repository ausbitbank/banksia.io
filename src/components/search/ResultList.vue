<template>
  <ul class="result-list" role="list">
    <li v-for="row in rows" :key="row.key" :data-result-key="row.key">
      <div
        class="result-row"
        :class="{ 'result-row--active': row.key === activeKey }"
      >
        <button
          type="button"
          class="result-row__open"
          @click="$emit('open', row)"
          @focus="$emit('hover', row)"
          @mouseenter="$emit('hover', row)"
        >
          <span class="result-row__icon" aria-hidden="true">
            <q-icon :name="row.icon || 'search'" size="19px" />
          </span>
          <span class="result-row__body">
            <span class="result-row__title">{{ row.title }}</span>
            <span
              v-if="row.description && !collapsed(row)"
              class="result-row__description"
            >{{ row.description }}</span>
            <span
              v-if="row.moderation?.primary && row.moderation?.display !== 'show'"
              class="result-row__moderation"
            >
              <q-icon name="shield" size="11px" aria-hidden="true" />
              {{ row.moderation.primary.label }}
            </span>
          </span>
          <span v-if="row.badge" class="result-row__badge">{{ row.badge }}</span>
          <q-icon name="arrow_forward" size="16px" class="result-row__arrow" aria-hidden="true" />
        </button>
        <bookmark-button
          v-if="postFor(row)"
          :post="postFor(row)"
          class="result-row__action result-row__bookmark"
        />
        <button
          v-if="canPreview(row)"
          type="button"
          class="result-row__action result-row__peek"
          :aria-label="$t('resultList.previewAria', { title: row.title })"
          :title="$t('resultList.quickPreview')"
          @click="peekRow(row)"
          @focus="$emit('hover', row)"
        >
          <q-icon name="visibility" size="16px" aria-hidden="true" />
        </button>
        <button
          v-if="absoluteLink(row)"
          type="button"
          class="result-row__action result-row__copy"
          :aria-label="$t('resultList.copyLinkAria', { title: row.title })"
          :title="$t('resultList.copyLink')"
          @click="copyLink(row)"
          @focus="$emit('hover', row)"
        >
          <q-icon name="link" size="16px" aria-hidden="true" />
        </button>
        <button
          v-if="showable(row)"
          type="button"
          class="result-row__show"
          :aria-label="$t('resultList.showAnywayAria', { title: row.title })"
          @click="showRow(row)"
          @focus="$emit('hover', row)"
        >
          {{ $t('resultList.showAnyway') }}
        </button>
      </div>
    </li>
    <li v-if="!rows.length" class="result-list__empty">{{ empty }}</li>
  </ul>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'
import BookmarkButton from 'src/components/BookmarkButton.vue'
import { openPostPeek } from 'src/services/post/postPeek'

export default {
  name: 'ResultList',
  components: { BookmarkButton },
  props: {
    rows: { type: Array, default: () => [] },
    activeKey: { type: String, default: '' },
    empty: { type: String, default: () => t('resultList.empty') }
  },
  emits: ['open', 'hover', 'show'],
  methods: {
    postFor (row) {
      if (row.kind !== 'post') return null
      const post = row.post
      if (!post || !post.author || !post.permlink) return null
      return post
    },
    canPreview (row) {
      return Boolean(this.postFor(row) && !this.collapsed(row))
    },
    absoluteLink (row) {
      if (!['post', 'tag', 'community'].includes(row.kind)) return ''
      const target = String(row.shareUrl || row.url || row.path || '')
      if (!target) return ''
      if (/^https?:\/\//i.test(target)) return target
      if (!target.startsWith('/')) return ''
      if (typeof window !== 'undefined' && window.location?.origin) {
        return window.location.origin + target
      }
      return target
    },
    peekRow (row) {
      const post = this.postFor(row)
      if (post) openPostPeek(post)
    },
    async copyLink (row) {
      const link = this.absoluteLink(row)
      if (!link) return
      try {
        await copyToClipboard(link)
        this.$q?.notify({ type: 'positive', message: t('resultList.linkCopied'), timeout: 1800 })
      } catch {
        this.$q?.notify({ type: 'negative', message: t('resultList.copyFailed'), timeout: 2200 })
      }
    },
    collapsed (row) {
      return row.moderation?.display === 'collapse' || row.moderation?.display === 'hide'
    },
    showable (row) {
      return Boolean(
        row.moderation?.primary &&
        (row.moderation.display === 'collapse' || row.moderation.display === 'hide')
      )
    },
    showRow (row) {
      this.$emit('show', row)
      // The action disappears after the decision flips to “shown”; keep
      // keyboard focus on the row's open button instead of dropping it to body.
      this.$nextTick(() => {
        const key = String(row.key || '')
        const item = [...this.$el.querySelectorAll('[data-result-key]')]
          .find(element => element.dataset.resultKey === key)
        item?.querySelector('.result-row__open')?.focus()
      })
    }
  }
}
</script>

<style scoped>
.result-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.result-row {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  width: 100%;
  min-height: 44px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
}

.result-row__open {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
  min-height: 44px;
  padding: 0.45rem 0.6rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.result-row:hover {
  border-color: var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.result-row__open:focus-visible,
.result-row__show:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.result-row--active {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
}

.result-row__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-link-hover);
}

.result-row__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.result-row__title {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-row__description {
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.result-row__moderation {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.result-row__badge {
  flex: none;
  padding: 0.05rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.result-row__arrow {
  flex: none;
  color: var(--c-text-faint);
}

.result-row__action {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--c-text-muted);
  cursor: pointer;
}

.result-row__action:hover {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link);
}

.result-row__action:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.result-row__bookmark.q-btn {
  min-height: 34px;
}

.result-row__show {
  flex: none;
  min-height: 34px;
  margin-right: 0.45rem;
  padding: 0 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-link);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.result-row__show:hover {
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
}

.result-list__empty {
  margin: 0;
  padding: 0.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}
</style>
