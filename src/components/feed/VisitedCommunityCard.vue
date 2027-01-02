<template>
  <div class="visited-community-card" @click.capture="markVisited">
    <community-card :card="card" :compact="compact" />
    <span
      v-if="hasNew"
      class="visited-community-card__badge"
      aria-hidden="true"
      :title="badgeLabel"
    >{{ badgeText }}</span>
    <span v-if="hasNew" class="visited-community-card__sr">{{ badgeLabel }}</span>
  </div>
</template>

<script>
import CommunityCard from 'components/community/CommunityCard.vue'
import { t } from 'src/i18n'
import { markCommunityVisitedInBrowser } from 'src/services/localVisits'

export default {
  name: 'VisitedCommunityCard',
  components: {
    CommunityCard
  },
  props: {
    card: { type: Object, required: true },
    compact: { type: Boolean, default: false },
    /** Result of postsSinceVisit for this community, or null when unfollowed. */
    badge: { type: Object, default: null }
  },
  computed: {
    count () {
      return Math.max(0, Number(this.badge?.count) || 0)
    },
    hasNew () {
      return Boolean(this.badge?.hasNew && this.count > 0)
    },
    badgeText () {
      return this.count > 99 ? '99+' : String(this.count)
    },
    badgeLabel () {
      return t('visitedCommunityCard.badgeLabel', { count: this.count })
    }
  },
  methods: {
    markVisited (event) {
      const link = event?.target?.closest ? event.target.closest('a[href]') : null
      if (link && this.card?.name) markCommunityVisitedInBrowser(this.card.name)
    }
  }
}
</script>

<style scoped>
.visited-community-card {
  position: relative;
  min-width: 0;
}

.visited-community-card__badge {
  position: absolute;
  top: 0.35rem;
  left: 3.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35em;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--c-surface-1);
  border-radius: 999px;
  background: var(--c-link);
  color: #fff;
  font-size: var(--fs-2xs);
  font-weight: 700;
  line-height: 1.4;
  pointer-events: none;
}

.visited-community-card__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
