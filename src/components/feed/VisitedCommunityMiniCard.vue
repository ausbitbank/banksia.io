<template>
  <div class="visited-community-mini" @click.capture="markVisited">
    <community-mini-card :card="card" />
    <span
      v-if="hasNew"
      class="visited-community-mini__badge"
      aria-hidden="true"
      :title="badgeLabel"
    >{{ badgeText }}</span>
    <span v-if="hasNew" class="visited-community-mini__sr">{{ badgeLabel }}</span>
  </div>
</template>

<script>
import CommunityMiniCard from 'components/community/CommunityMiniCard.vue'
import { t } from 'src/i18n'
import { markCommunityVisitedInBrowser } from 'src/services/localVisits'

export default {
  name: 'VisitedCommunityMiniCard',
  components: {
    CommunityMiniCard
  },
  props: {
    card: { type: Object, required: true },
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
      return t('visitedCommunityMiniCard.badgeLabel', { count: this.count })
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
.visited-community-mini {
  position: relative;
  flex: 0 0 auto;
  width: 245px;
  min-width: 0;
}

.visited-community-mini__badge {
  position: absolute;
  top: 0.25rem;
  left: 2.25rem;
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

.visited-community-mini__sr {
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
