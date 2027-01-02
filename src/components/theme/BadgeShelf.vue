<template>
  <section v-if="badges.length" class="skin-badges" aria-labelledby="skin-badges-title">
    <h2 id="skin-badges-title" class="skin-shelf__label">{{ $t('badgeShelf.title') }}</h2>
    <ul class="skin-badges__list">
      <li v-for="badge in badges" :key="badge.source + ':' + badge.id">
        <button
          type="button"
          class="skin-badge-chip"
          :aria-label="chipLabel(badge)"
          @click="openBadge(badge)"
        >
          <img :src="badge.image" :alt="$t('badgeShelf.imageAlt', { title: badge.title })" class="skin-badge-chip__image" loading="lazy" />
          <span class="skin-badge-chip__text">
            <span class="skin-badge-chip__title">{{ badge.title }}</span>
            <span class="skin-badge-chip__meta">
              <span v-if="chipValue(badge)" class="skin-badge-chip__value">{{ chipValue(badge) }}</span>
              <span class="skin-badge-chip__issuer">
                <q-icon v-if="badge.verified" name="verified" size="12px" aria-hidden="true" />
                {{ badge.issuer }}<template v-if="badge.verified"> · {{ $t('badgeShelf.verified') }}</template>
              </span>
            </span>
          </span>
        </button>
      </li>
    </ul>

    <q-dialog v-model="dialogOpen">
      <q-card v-if="active" class="skin-badge-dialog">
        <q-card-section class="skin-badge-dialog__head">
          <img :src="active.image" :alt="$t('badgeShelf.imageAlt', { title: active.title })" class="skin-badge-dialog__image" />
          <div>
            <div class="skin-badge-dialog__eyebrow">{{ active.issuer }}</div>
            <h2 class="skin-badge-dialog__title">{{ active.title }}</h2>
            <p v-if="dialogValue(active)" class="skin-badge-dialog__value">{{ dialogValue(active) }}</p>
            <p v-if="active.verified" class="skin-badge-dialog__verified">
              <q-icon name="verified" size="15px" aria-hidden="true" />
              {{ $t('badgeShelf.verifiedBy', { issuer: active.issuer }) }}
            </p>
          </div>
        </q-card-section>
        <q-card-section v-if="active.description" class="skin-badge-dialog__body">
          <p>{{ active.description }}</p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            icon="refresh"
            :label="$t('badgeShelf.refresh')"
            :loading="refreshing"
            class="skin-badge-dialog__refresh"
            @click="$emit('refresh')"
          />
          <a
            v-if="active.url"
            class="skin-badge-dialog__link"
            :href="active.url"
            target="_blank"
            rel="noopener noreferrer"
          >{{ $t('badgeShelf.viewOn', { source: active.source === 'peakd' ? 'PeakD' : 'HiveBuzz' }) }}</a>
          <q-btn flat no-caps :label="$t('common.close')" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </section>
</template>

<style scoped>
.skin-badges__list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.skin-badge-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  max-width: 220px;
  padding: 0.25rem 0.5rem 0.25rem 0.25rem;
  border: 1px solid color-mix(in srgb, var(--skin-border, var(--c-border)) 70%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--skin-surface, var(--c-surface)) 70%, transparent);
  color: var(--skin-text, var(--c-text));
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.skin-badge-chip:hover,
.skin-badge-chip:focus-visible {
  border-color: var(--skin-primary, var(--c-primary));
}

.skin-badge-chip__image {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  /* HiveBuzz badges are 250x300 with a count under the hexagon. A circular
     cover crop removed that count; contain keeps the whole badge visible. */
  object-fit: contain;
}

.skin-badge-chip__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.skin-badge-chip__title,
.skin-badge-chip__issuer {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skin-badge-chip__title {
  font-size: var(--fs-2xs);
  font-weight: 650;
}

.skin-badge-chip__meta {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.skin-badge-chip__value {
  color: var(--skin-primary, var(--c-primary));
  font-size: var(--fs-2xs);
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.skin-badge-chip__issuer {
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
}

.skin-badge-dialog {
  width: min(460px, 94vw);
  background: var(--c-surface);
}

.skin-badge-dialog__head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.skin-badge-dialog__image {
  width: 58px;
  height: 58px;
  border-radius: 8px;
  object-fit: contain;
}

.skin-badge-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.skin-badge-dialog__title {
  margin: 0.15rem 0;
  font-size: var(--fs-base);
}

.skin-badge-dialog__value {
  margin: 0.15rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.skin-badge-dialog__verified {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0.15rem 0 0;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.skin-badge-dialog__body p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.skin-badge-dialog__link {
  margin-right: auto;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
}
</style>

<script>
import { describeBadgeValue, formatBadgeValue, normalizeBadge } from 'src/services/badges'
import { t } from 'src/i18n'

export default {
  name: 'BadgeShelf',
  props: {
    badges: { type: Array, default: () => [] },
    refreshing: { type: Boolean, default: false }
  },
  emits: ['refresh'],
  data () {
    return {
      dialogOpen: false,
      active: null
    }
  },
  watch: {
    badges (list) {
      if (!this.active) return
      const key = this.active.source + ':' + this.active.id
      const next = (Array.isArray(list) ? list : []).find(badge => badge.source + ':' + badge.id === key)
      if (next) {
        this.active = normalizeBadge(next) || next
      } else {
        this.dialogOpen = false
        this.active = null
      }
    }
  },
  methods: {
    openBadge (badge) {
      this.active = normalizeBadge(badge) || badge
      this.dialogOpen = true
    },
    chipLabel (badge) {
      const value = this.chipValue(badge)
      const issuer = badge.verified
        ? t('badgeShelf.verifiedIssuer', { issuer: badge.issuer })
        : t('badgeShelf.issuerBadge', { issuer: badge.issuer })
      return [badge.title, value, issuer].filter(Boolean).join(' — ')
    },
    chipValue (badge) {
      // The level is already in the title ("Level 4"); repeating it as a value
      // would bring back the noisy "HiveBuzz level / HiveBuzz" chip.
      if (badge.metric === 'level') return ''
      return formatBadgeValue(badge, { compact: true })
    },
    dialogValue (badge) {
      if (badge.metric === 'level') return ''
      return describeBadgeValue(badge)
    }
  }
}
</script>
