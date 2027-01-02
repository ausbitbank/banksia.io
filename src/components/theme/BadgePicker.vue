<template>
  <div class="badge-picker">
    <div class="badge-picker__head">
      <div class="badge-picker__summary">
        <span class="badge-picker__count">{{ $t('badgePicker.selectedCount', { selected: selected.length, limit }) }}</span>
        <span v-if="updatedLabel" class="badge-picker__updated">{{ updatedLabel }}</span>
      </div>
      <div class="badge-picker__actions">
        <q-input
          v-model="filter"
          dense
          outlined
          clearable
          :placeholder="$t('badgePicker.find')"
          :aria-label="$t('badgePicker.find')"
          class="badge-picker__search"
        >
          <template #prepend>
            <q-icon name="search" size="16px" aria-hidden="true" />
          </template>
        </q-input>
        <q-btn
          v-if="selected.length"
          flat
          dense
          no-caps
          :label="$t('badgePicker.clear')"
          :aria-label="$t('badgePicker.clearAria')"
          @click="$emit('update:selected', [])"
        />
        <q-btn
          flat
          dense
          no-caps
          icon="refresh"
          :label="$t('badgePicker.refresh')"
          :loading="loading"
          @click="$emit('refresh')"
        />
      </div>
    </div>

    <p v-if="isAtLimit" class="badge-picker__limit" role="status">
      {{ $t('badgePicker.limitReached', { limit }) }}
    </p>

    <section
      v-for="group in groups"
      :key="group.source"
      class="badge-picker__group"
      :aria-labelledby="'badge-picker-' + group.source"
    >
      <div class="badge-picker__group-head">
        <h3 :id="'badge-picker-' + group.source" class="badge-picker__group-title">
          <q-icon :name="group.icon" size="16px" aria-hidden="true" />
          {{ group.label }}
        </h3>
        <span class="badge-picker__group-meta">
          <template v-if="group.status === 'loading'">{{ $t('badgePicker.scanning') }}</template>
          <template v-else-if="group.total">{{ $t('badgePicker.badges', { count: group.total }) }}</template>
          <template v-else>{{ $t('badgePicker.noneFound') }}</template>
        </span>
      </div>
      <p class="badge-picker__group-hint">{{ group.hint }}</p>

      <div v-if="group.source === 'hivebuzz' && levelBadge" class="badge-picker__level">
        <button
          type="button"
          class="badge-pick badge-pick--level"
          :class="{ 'is-selected': showLevel }"
          :aria-pressed="showLevel"
          :aria-label="$t('badgePicker.showLevelAria', { title: levelBadge.title })"
          @click="$emit('update:showLevel', !showLevel)"
        >
          <img v-if="levelBadge.image" :src="levelBadge.image" alt="" class="badge-pick__image" loading="lazy" />
          <span class="badge-pick__body">
            <span class="badge-pick__title">{{ levelBadge.title }}</span>
            <span class="badge-pick__meta">
              <span class="badge-pick__issuer">{{ $t('badgePicker.levelLabel') }}</span>
            </span>
          </span>
          <q-icon
            :name="showLevel ? 'check_circle' : 'add_circle_outline'"
            size="18px"
            class="badge-pick__check"
            aria-hidden="true"
          />
        </button>
      </div>

      <p v-if="group.status === 'loading' && !group.total" class="badge-picker__empty">
        <q-spinner-dots size="18px" color="primary" aria-hidden="true" />
        {{ group.loadingLabel }}
      </p>
      <p v-else-if="group.status === 'error' && !group.total" class="badge-picker__empty">
        {{ group.errorLabel }}
        <q-btn flat dense no-caps icon="refresh" :label="$t('common.retry')" class="badge-picker__retry" @click="$emit('refresh')" />
      </p>
      <p v-else-if="group.total && !group.badges.length" class="badge-picker__empty">
        {{ $t('badgePicker.noMatch', { label: group.label, filter }) }}
      </p>
      <p v-else-if="!group.total" class="badge-picker__empty">{{ group.emptyLabel }}</p>

      <ul v-if="group.badges.length" class="badge-picker__grid">
        <li v-for="badge in group.badges" :key="badge.source + ':' + badge.id">
          <button
            type="button"
            class="badge-pick"
            :class="{ 'is-selected': isSelected(badge), 'is-placeholder': badge.placeholder }"
            :aria-pressed="isSelected(badge)"
            :aria-label="badgeAria(badge)"
            :title="badgeAria(badge)"
            :disabled="isAtLimit && !isSelected(badge)"
            @click="toggleBadge(badge)"
          >
            <img v-if="badge.image" :src="badge.image" alt="" class="badge-pick__image" loading="lazy" />
            <span v-else class="badge-pick__image badge-pick__image--empty" aria-hidden="true">
              <q-icon name="workspace_premium" size="18px" />
            </span>
            <span class="badge-pick__body">
              <span class="badge-pick__title">{{ badge.title }}</span>
              <span class="badge-pick__meta">
                <span v-if="valueText(badge)" class="badge-pick__value">{{ valueText(badge) }}</span>
                <span class="badge-pick__issuer">{{ badge.issuer }}</span>
              </span>
              <span v-if="badge.verified" class="badge-pick__verified">
                <q-icon name="verified" size="12px" aria-hidden="true" />
                {{ $t('badgePicker.verified') }}
              </span>
              <span v-if="badge.placeholder" class="badge-pick__saved">{{ $t('badgePicker.placeholderNote') }}</span>
            </span>
            <q-icon
              :name="isSelected(badge) ? 'check_circle' : 'add_circle_outline'"
              size="18px"
              class="badge-pick__check"
              aria-hidden="true"
            />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.badge-picker__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.55rem;
}

.badge-picker__summary {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.badge-picker__count {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 650;
}

.badge-picker__updated {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.badge-picker__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  flex: 1 1 240px;
}

.badge-picker__search {
  flex: 1 1 150px;
  max-width: 240px;
}

.badge-picker__limit {
  margin: 0 0 0.5rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.badge-picker__group + .badge-picker__group {
  margin-top: 0.8rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--c-border-subtle);
}

.badge-picker__group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.badge-picker__group-title {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  font-size: var(--fs-sm);
  font-weight: 650;
}

.badge-picker__group-meta {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.badge-picker__group-hint {
  margin: 0.1rem 0 0.45rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.badge-picker__level {
  margin-bottom: 0.45rem;
}

.badge-picker__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.badge-picker__empty {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.25rem 0 0.5rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.badge-picker__retry {
  margin-left: 0.1rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
}

.badge-pick {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  height: 100%;
  padding: 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.badge-pick:hover:not(:disabled),
.badge-pick:focus-visible {
  border-color: var(--c-primary);
}

.badge-pick.is-selected {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 10%, var(--c-surface-2));
}

.badge-pick:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.badge-pick--level {
  max-width: 300px;
}

.badge-pick__image {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 6px;
  object-fit: contain;
}

.badge-pick__image--empty {
  display: grid;
  place-items: center;
  background: var(--c-surface);
  color: var(--c-text-faint);
}

.badge-pick__body {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 0;
  flex: 1;
}

.badge-pick__title {
  overflow: hidden;
  font-size: var(--fs-xs);
  font-weight: 650;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.badge-pick__meta {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  font-size: var(--fs-2xs);
}

.badge-pick__value {
  color: var(--c-primary);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.badge-pick__issuer {
  overflow: hidden;
  color: var(--c-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.badge-pick__verified {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.badge-pick__saved {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.badge-pick__check {
  flex: none;
  color: var(--c-text-faint);
}

.badge-pick.is-selected .badge-pick__check {
  color: var(--c-primary);
}
</style>

<script>
import { formatDate, t } from 'src/i18n'
import { formatBadgeValue } from 'src/services/badges'

const SOURCE_META = [
  {
    source: 'peakd',
    label: 'PeakD',
    icon: 'workspace_premium',
    hintKey: 'badgePicker.source.peakdHint',
    loadingKey: 'badgePicker.source.peakdLoading',
    emptyKey: 'badgePicker.source.peakdEmpty',
    errorKey: 'badgePicker.source.peakdError',
    sortByTitle: true
  },
  {
    source: 'hivebuzz',
    label: 'HiveBuzz',
    icon: 'emoji_events',
    hintKey: 'badgePicker.source.hivebuzzHint',
    loadingKey: 'badgePicker.source.hivebuzzLoading',
    emptyKey: 'badgePicker.source.hivebuzzEmpty',
    errorKey: 'badgePicker.source.hivebuzzError',
    sortByTitle: false
  }
]

export default {
  name: 'BadgePicker',
  props: {
    badges: { type: Array, default: () => [] },
    selected: { type: Array, default: () => [] },
    levelBadge: { type: Object, default: null },
    showLevel: { type: Boolean, default: true },
    limit: { type: Number, default: 6 },
    loading: { type: Boolean, default: false },
    status: { type: Object, default: () => ({}) },
    updatedAt: { type: Number, default: 0 }
  },
  emits: ['update:selected', 'update:showLevel', 'refresh'],
  data () {
    return {
      filter: ''
    }
  },
  computed: {
    selectedSet () {
      return new Set(this.selected)
    },
    isAtLimit () {
      return this.selected.length >= this.limit
    },
    updatedLabel () {
      if (!this.updatedAt) return ''
      const time = formatDate(this.updatedAt, { hour: '2-digit', minute: '2-digit' })
      return t('badgePicker.updated', { time })
    },
    groups () {
      const byKey = new Map(this.badges.map(badge => [this.badgeKey(badge), badge]))
      for (const key of this.selected) {
        if (byKey.has(key)) continue
        const separator = key.indexOf(':')
        const source = key.slice(0, separator)
        const id = key.slice(separator + 1)
        if (!source || !id) continue
        byKey.set(key, {
          source,
          id,
          title: id,
          issuer: source === 'peakd' ? 'PeakD' : 'HiveBuzz',
          image: '',
          value: null,
          metric: '',
          unit: '',
          verified: false,
          placeholder: true
        })
      }
      const query = String(this.filter || '').trim().toLowerCase()
      return SOURCE_META.map(meta => {
        const all = [...byKey.values()].filter(badge => badge.source === meta.source)
        if (meta.sortByTitle) all.sort((a, b) => String(a.title).localeCompare(String(b.title)))
        all.sort((a, b) => Number(this.selectedSet.has(this.badgeKey(b))) - Number(this.selectedSet.has(this.badgeKey(a))))
        const matching = query
          ? all.filter(badge => this.searchText(badge).includes(query))
          : all
        return {
          ...meta,
          hint: t(meta.hintKey),
          loadingLabel: t(meta.loadingKey),
          emptyLabel: t(meta.emptyKey),
          errorLabel: t(meta.errorKey),
          badges: matching,
          total: all.length,
          status: this.status?.[meta.source] || 'idle'
        }
      })
    }
  },
  methods: {
    badgeKey (badge) {
      return badge?.source && badge?.id ? badge.source + ':' + badge.id : ''
    },
    isSelected (badge) {
      return this.selectedSet.has(this.badgeKey(badge))
    },
    valueText (badge) {
      if (badge.metric === 'level') return ''
      return formatBadgeValue(badge, { compact: true })
    },
    searchText (badge) {
      return [badge.title, badge.issuer, badge.id, this.valueText(badge)].join(' ').toLowerCase()
    },
    badgeAria (badge) {
      const parts = [badge.title]
      if (badge.placeholder) {
        parts.push(t('badgePicker.ariaSaved'))
      } else {
        const value = this.valueText(badge)
        if (value) parts.push(value)
        parts.push(badge.issuer)
        if (badge.verified) parts.push(t('badgePicker.ariaVerified'))
      }
      parts.push(this.isSelected(badge) ? t('badgePicker.ariaSelected') : t('badgePicker.ariaNotSelected'))
      return parts.join(', ')
    },
    toggleBadge (badge) {
      const key = this.badgeKey(badge)
      if (!key) return
      const next = new Set(this.selected)
      if (next.has(key)) {
        next.delete(key)
      } else {
        if (next.size >= this.limit) return
        next.add(key)
      }
      this.$emit('update:selected', [...next])
    }
  }
}
</script>
